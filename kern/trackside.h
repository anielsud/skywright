// What stands by the race circuit and is no building of its own (raceway.h, #1003): the people in the main stand and on the pits' terraces, the nets on the pit wall and the fence before the stand, what is on the
// big screen, the start's lights, the glow of the floodlights. Drawn with New York's landmarks (sited.h), whose layer this is a part of.
//   people   a bay of a stand is a block of the stunt park's spectators (sited.h Figures): the finest figure from close by, then two plainer ones, all moving; further off each is a few flat pieces in the same
//            clothes in the same seat, which don't move; past that the stand's own far shape has them painted. Who sits where, and in what, is made from the bay's number
#pragma once
#include "laps.h"
namespace game { namespace sited { namespace trackside {
using raceway::at; using raceway::AX; using raceway::AZ;
static constexpr float FINE[4] = {0, 9, 22, 45}, PLAIN[4] = {12, 22, 55, 110}, MOVING[4] = {28, 45, 110, 170}, SEATED[4] = {220, 320, 600, 900}, NETS[4] = {90, 140, 260, 400}; // (m, by tier: how far off its box a block is drawn as the finest figure, the next, the plainest; as flat pieces; how far off a net is seen)
struct Seat { float x, y, z; }; // (the raceway's own frame)
// a block's seats, one after another; every one: f(where, which row)
template <class F> static void stand(int bay, F f) { using namespace raceway; const double c = STAND_X + (bay + .5) * BAY; for (int r = 0; r < 8; r++) for (int s = 0; s < 16; s++) f(Seat{(float)(c - (-3.7 + s * .55)), (float)(1.3 + r * .36), (float)(STAND_Z - (.9 + r * .8 + .57))}, r, .72); for (int r = 0; r < 17; r++) for (int s = 0; s < 18; s++) f(Seat{(float)(c - (-3.75 + s * .5)), (float)(7 + r * .5), (float)(STAND_Z - (11.4 + r * .82 + .47))}, 8 + r, .84); }
template <class F> static void terrace(int bay, F f) { using namespace raceway; const double c = PIT_X + (bay + .5) * raceway::PIT; for (int k = 0; k < 2; k++) for (int r = 0; r < (k ? 2 : 4); r++) for (int s = 0; s < 21; s++) f(Seat{(float)(c - 4.9 + s * .5), (float)((k ? 9.95 : 4.95) + r * .36), (float)(FRONT + (k ? -3.28 : -5.08) + r * .85 + .5)}, r + k * 4, .5); }
static u32 pick(Rnd& r, const u32* L, int n) { return L[(int)(r() * n)]; }
// block k as rows for the figures (crowd_low.mat, sited.h fans); -> how many. The bays past the stand's are the terraces'
static int people(int k, float* R, float* b) {
  static const u32 PLAIN_[12] = {0xe9e7e2, 0x1d2a44, 0x7d8188, 0x2f5c9a, 0xa3262a, 0x9fb4c9, 0x3c5a3a, 0xdfe3ea, 0x111214, 0x41657e, 0xf0ede4, 0x5b2f3c}, LEGS[6] = {0x23314d, 0x1a1b1e, 0x3b3e45, 0x2e3a5a, 0x5d6268, 0x3a5070}, SKIN[6] = {0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520}, HAIR[6] = {0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a};
  Rnd r{(u32)(9176 + k * 131)}; int n = 0; const bool pits = k >= raceway::STANDS; for (int e = 0; e < 3; e++) { b[e] = 1e30f; b[e + 3] = -1e30f; } const u32 *T = raceway::TEAM; const int A = (int)(r() * 10), B = (int)(r() * 10); const double yaw = jatan2(pits ? AZ : -AZ, pits ? -AX : AX); /* (whose supporters sit together here; they look at the track) */
  const auto sit = [&](Seat s, int row, double full) {
    if (r() > full) return; const V3 p = at(s.x + (r() - .5) * .14, s.y, s.z); const double own = r(), y = yaw + (r() - .5) * .5, tall = 1.5 + r() * .36, pace = .8 + r() * .45, when = r() * 40; const u32 team = T[own < .2 ? A : own < .28 ? B : (int)(r() * 10)], shirt = own < .34 ? team : pick(r, PLAIN_, 12), legs = pick(r, LEGS, 6), skin = pick(r, SKIN, 6), hair = r() < .4 ? own < .34 ? team : pick(r, PLAIN_, 12) : pick(r, HAIR, 6);
    const float q[16] = {(float)p.x, (float)p.y, (float)p.z, 1e6f, (float)(fsin(y) * 1e-6), (float)(fcos(y) * 1e-6), 0, (float)(pace * tall / 16), (float)when, 0, (float)tall, 0, (float)shirt, (float)legs, (float)skin, (float)hair}; memcpy(R + n * 16, q, 64); n++;
    for (int e = 0; e < 3; e++) { b[e] = (float)lo(b[e], q[e] - (e == 1 ? .2 : .8)); b[e + 3] = (float)hi(b[e + 3], q[e] + (e == 1 ? 2.4 : .8)); }
  };
  if (pits) terrace(k - raceway::STANDS, sit); else stand(k, sit); return n;
}
// the same people as flat pieces: chest, shoulders, lap, face, hair, each two triangles
static Lists cards(const float* R, int n) {
  static const float Q[5][4][3] = {{{-.21f, .46f, .13f}, {.21f, .46f, .13f}, {.2f, 1.0f, .1f}, {-.2f, 1.0f, .1f}}, {{-.2f, 1.0f, .1f}, {.2f, 1.0f, .1f}, {.16f, 1.06f, -.1f}, {-.16f, 1.06f, -.1f}}, {{-.2f, .5f, .5f}, {.2f, .5f, .5f}, {.2f, .57f, .1f}, {-.2f, .57f, .1f}}, {{-.08f, 1.03f, .1f}, {.08f, 1.03f, .1f}, {.09f, 1.24f, .11f}, {-.09f, 1.24f, .11f}}, {{-.09f, 1.2f, .125f}, {.09f, 1.2f, .125f}, {.08f, 1.31f, -.04f}, {-.08f, 1.31f, -.04f}}};
  static const float N[5][2] = {{.25f, .97f}, {.97f, .25f}, {.98f, .2f}, {.1f, .99f}, {.8f, .6f}}; static const u8 WEAR[5] = {12, 12, 13, 14, 15}; static const float SHADE[5] = {.8f, 1, .75f, .95f, 1}; const int nv = n * 20; float *P = anew<float>(nv * 3 + 1), *M = anew<float>(nv * 3 + 1), *C = anew<float>(nv * 3 + 1); u32* I = anew<u32>(n * 30 + 1);
  for (int i = 0; i < n; i++) { const float* r = R + i * 16; const double l = hyp2(r[4], r[5]), sx = r[4] / l, cz = r[5] / l, k = r[10] / 1.68;
    for (int q = 0; q < 5; q++) { float rgb[3]; stood::rgb(rgb, (u32)r[WEAR[q]]); for (int e = 0; e < 4; e++) { const float* v = Q[q][e]; const int o = (i * 20 + q * 4 + e) * 3; P[o] = (float)(r[0] + (cz * v[0] + sx * v[2]) * k); P[o + 1] = (float)(r[1] + v[1] * k); P[o + 2] = (float)(r[2] + (cz * v[2] - sx * v[0]) * k); M[o] = (float)(sx * N[q][1]); M[o + 1] = N[q][0]; M[o + 2] = (float)(cz * N[q][1]); for (int c = 0; c < 3; c++) C[o + c] = rgb[c] * SHADE[q] * (q == 0 && e < 2 ? .7f : 1); }
      static const u8 TWO[6] = {0, 1, 2, 0, 2, 3}; for (int e = 0; e < 6; e++) I[(i * 5 + q) * 6 + e] = (u32)(i * 20 + q * 4 + TWO[e]); } }
  int wide = 4; const void* ix = I; if (nv <= 65535) { u16* J = anew<u16>(n * 30 + 1); for (int i = 0; i < n * 30; i++) J[i] = (u16)I[i]; ix = J; wide = 2; } return {nv, P, M, 0, C, ix, n * 30, wide, {}};
}
// a net of steel wire, the diamonds 5 cm wide: 8 of them across; thin enough to see through, a haze from far off
static void wire(u8* o) { using namespace airpaint; const airpaint::Pic P{o, 128, 128}; for (int i = 0; i < 128 * 128; i++) { u8* p = o + i * 4; p[0] = 150; p[1] = 155; p[2] = 158; p[3] = 0; } Brush K(P); for (int k = -128; k < 256; k += 16) for (int e = 0; e < 2; e++) { K.path().to(k + e * 128, 0).line(k + 128 - e * 128, 128); K.bands(1.5); K.cover([&](int, int x, int y, float v) { u8* p = P.at(x, y); p[3] = (u8)(p[3] + (235 - p[3]) * v + 0.5f); }); } }
static void nets(Sited& T, int tier) {
  using namespace raceway; T.net = painted(T, 128, wire, SRGBA8); constexpr int FEW = 4;
  for (int side = 0; side < 2; side++) for (int k = 0, k1; k < raceway::WALLS; k = k1) {
    if (!side && k == OPEN) { k1 = k + 1; continue; } k1 = (int)lo(k + FEW, raceway::WALLS); if (!side && k < OPEN && k1 > OPEN) k1 = OPEN; /* (none across the opening) */
    const double x0 = WALL_X + k * raceway::PIT, x1 = WALL_X + k1 * raceway::PIT, L[3][2] = {{1.1, side ? -WALL_Z - .42 : WALL_Z + .2}, {3.5, side ? -WALL_Z - .42 : WALL_Z + .2}, {4.05, -WALL_Z + .13}}; const int n = side ? 3 : 2; float *P = anew<float>(n * 6), *N = anew<float>(n * 6), *U = anew<float>(n * 4); u16* I = anew<u16>((n - 1) * 6); double v = 0;
    for (int r = 0; r < n; r++) { if (r) v += hyp2(L[r][0] - L[r - 1][0], L[r][1] - L[r - 1][1]); for (int e = 0; e < 2; e++) { const V3 p = at(e ? x1 : x0, L[r][0], L[r][1]); const int o = r * 2 + e; P[o * 3] = (float)p.x; P[o * 3 + 1] = (float)p.y; P[o * 3 + 2] = (float)p.z; const double s = side ? .5 : -.5; N[o * 3] = (float)(-AZ * s); N[o * 3 + 1] = .8f; N[o * 3 + 2] = (float)(AX * s); U[o * 2] = (float)((e ? x1 - x0 : 0) / .4); U[o * 2 + 1] = (float)(v / .4); } if (r) { const u16 a = (u16)(r * 2 - 2); const u16 q[6] = {a, (u16)(a + 1), (u16)(a + 3), a, (u16)(a + 3), (u16)(a + 2)}; memcpy(I + (r - 1) * 6, q, 12); } }
    const int i = sited::stand(T, NETTING, {n * 2, P, N, U, 0, I, (n - 1) * 6, 2, {}}, UNIT, false); float b[6]; about(P, n * 2, UNIT, b); T.band(i, b, 0, NETS[tier]);
  }
}
// what is on the big screen: the best laps, yours among them, and the lap from above
static constexpr int SW = 1024, SH = 576;
static const char* const TEAMS[10] = {"FALCON", "COMET", "THUNDER", "NOVA", "TURBO", "RAPTOR", "BOLT", "ORBIT", "BLAZE", "STORM"}; // (raceway.h TEAM's; tools/models/raceway/paint.py)
static void clock(char* o, double s) { const int ms = (int)jround(s * 1000), m = ms / 60000, r = ms % 60000; const int d[6] = {r / 10000, r / 1000 % 10, -1, r / 100 % 10, r / 10 % 10, r % 10}; int n = 0; if (m > 9) o[n++] = (char)('0' + m / 10 % 10); o[n++] = (char)('0' + m % 10); o[n++] = ':'; for (const int q : d) o[n++] = q < 0 ? '.' : (char)('0' + q); o[n] = 0; }
// lap w's times, the quickest eight, and yours if none of those is; the lap you last drove here in yellow
static void shown(u8* o, const Laps& L, const ::Track* T) {
  using namespace airpaint; const airpaint::Pic P{o, SW, SH}; flat(P, 0x0b1626); Brush K(P); const auto say = [&](const char* s, double x, double y, double size, u32 c) { K.spell(s, x, y + letters::SANS_CAP * size / (double)letters::EM / 2, size); K.full(airpaint::rgb(c)); };
  static const char* const LAPS[Laps::WAYS] = {"GRAND PRIX LAP", "SHORT LAP", "RALLYCROSS LAP"}; const int w = L.which; rect(P, 0, 0, SW, 76, airpaint::rgb(0xb3221c)); say("BEST LAPS", 30, 38, 46, 0xffffff); say(LAPS[w], SW - 30 - Brush::across(LAPS[w], 30), 38, 30, 0xffe9a8);
  Laps::Row R[10 + Laps::MINE]; const int n = L.rows(w, R); int row[8], own = -1; for (int k = 0; k < 8; k++) row[k] = k; for (int k = n - 1; k >= 0; k--) if (R[k].team < 0) own = k; if (own > 7) row[7] = own;
  for (int k = 0; k < 8; k++) { const Laps::Row& r = R[row[k]]; const bool you = r.team < 0, now = you && L.last == L.last && ab(r.s - L.last) < 1e-3; const double y = 116 + k * 57; rect(P, 24, y - 24, 460, 48, airpaint::rgb(you ? 0x7a5a00 : k & 1 ? 0x12233a : 0x182c48)); rect(P, 82, y - 24, 10, 48, airpaint::rgb(you ? 0xffd23a : raceway::TEAM[r.team])); char q[3] = {}; const int at_ = r.place; if (at_ > 9) q[0] = (char)('0' + at_ / 10), q[1] = (char)('0' + at_ % 10); else q[0] = (char)('0' + at_); say(q, 74 - Brush::across(q, 30), y, 30, 0xffd23a);
    const char* name = you ? r.name : TEAMS[r.team]; double size = 30; const double wide = Brush::across(name, size); if (wide > 225) size *= 225 / wide; say(name, 104, y, size, now ? 0xffd23a : 0xffffff); char t[12]; clock(t, r.s); say(t, 472 - Brush::across(t, 28), y, 28, you ? 0xffe9a8 : k ? 0x9fd0ff : 0x35d06a); }
  double b[4] = {INF, INF, -INF, -INF}; const auto all = [&](auto f) { if (T) for (int e = 0; e < Laps::WAYS; e++) { const auto& W = T->way[(w + 1 + e) % Laps::WAYS]; f(W, e == Laps::WAYS - 1); } }; all([&](const ::Track::Way& W, bool) { for (int k = 0; k < W.n; k++) { b[0] = lo(b[0], W.p[k].x); b[1] = lo(b[1], W.p[k].z); b[2] = hi(b[2], W.p[k].x); b[3] = hi(b[3], W.p[k].z); } });
  if (!(b[2] > b[0])) return; const double s = lo(470 / (b[2] - b[0]), 440 / (b[3] - b[1])), x0 = 758 - (b[0] + b[2]) / 2 * s, y0 = 326 - (b[1] + b[3]) / 2 * s; const auto path = [&](const ::Track::Way& W) { K.path(); for (int k = 0; k < W.n; k += 3) { const auto& p = W.p[k]; if (k) K.line(x0 + p.x * s, y0 + p.z * s); else K.to(x0 + p.x * s, y0 + p.z * s); } K.line(x0 + W.p[0].x * s, y0 + W.p[0].z * s); };
  all([&](const ::Track::Way& W, bool this_) { if (!this_) { path(W); K.drawn(airpaint::rgb(0x35506f), 7); } }); path(T->way[w]); K.drawn(airpaint::rgb(0x35506f), 17); path(T->way[w]); K.drawn(airpaint::rgb(0xffffff), 7);
  { const double x = x0 + raceway::X0 * s, y = y0 + raceway::Z0 * s; K.path().to(x - raceway::AZ * 16, y + raceway::AX * 16).line(x + raceway::AZ * 16, y - raceway::AX * 16); K.drawn(airpaint::rgb(0xe0342c), 7); } // (the start line)
}
static void painted(Sited& T) { u8* o = anew<u8>(SW * SH * 4); shown(o, TIMED, (const ::Track*)T.from); T.texels(T.deck, SW, SH, o, SW * SH * 4); Kit::mips(T.deck); T.shown = TIMED.news; }
// a frame: the screen as the laps are, the start's lights: green while the track is open, or as many reds as burn (laps.h)
static void frame(Sited& T, float* F) { if (T.reds < 0) return; if (T.shown != TIMED.news) painted(T); const int n = TIMED.reds; F[T.reds] = n == 0 || n == 6; for (int k = 0; k < 5; k++) F[T.reds + 1 + k] = n < 6 && k < n; }
static void screen(Sited& T) {
  using namespace raceway; T.deck = T.texture(SW, SH, SRGBA8, Kit::levels(SW)); painted(T);
  const Placed S = placed(SCREEN_X, SCREEN_Z, SCREEN, 0, 0, false, SCREEN_TURN); const V3 X = {S.ax, 0, S.az}, Z = {-S.az, 0, S.ax}; static float P[12], N[12], U[8] = {0, 0, 1, 0, 1, 1, 0, 1}; static u16 I[6] = {0, 1, 2, 0, 2, 3}; /* (one who looks at it has its x to their left) */
  for (int e = 0; e < 4; e++) { const V3 p = S.p + X * (e == 0 || e == 3 ? 6.4 : -6.4) + Z * -.03 + V3{0, e < 2 ? 4.6 : 11.8, 0}; const double v[6] = {p.x, p.y, p.z, -Z.x, 0, -Z.z}; for (int c = 0; c < 3; c++) { P[e * 3 + c] = (float)v[c]; N[e * 3 + c] = (float)v[3 + c]; } } sited::stand(T, SCREEN_, {4, P, N, U, 0, I, 6, 2, {}}, UNIT);
}
// the start's lamps, discs just before their glasses (shapes.py gantry: how high, how far across); rgb: the row's
// (from box c0 up to c1)
static int startLamps(Sited& T, int row0, int row1, int c0, int c1, u32 rgb) {
  constexpr int SIDES = 12; const int n = (row1 - row0) * (c1 - c0) * 2, nv = n * (SIDES + 1); float *P = anew<float>(nv * 3), *N = anew<float>(nv * 3), *C = anew<float>(nv * 3); u16* I = anew<u16>(n * SIDES * 3); int v = 0, c = 0; float c3[3]; stood::rgb(c3, rgb); static const double Y[3] = {5.62, 6.02, 6.42};
  for (int r = row0; r < row1; r++) for (int k = c0 * 2; k < c1 * 2; k++) { const int o = v; for (int e = 0; e <= SIDES; e++) { const double a = e * PI * 2 / SIDES, R = e < SIDES ? .14 : 0; const V3 p = at(raceway::GANTRY_X - .69, Y[r] + R * fsin(a), -3 + (k >> 1) * 1.5 + (k & 1 ? .3 : -.3) + R * fcos(a)); const double q[6] = {p.x, p.y, p.z, -AX, 0, -AZ}; for (int i = 0; i < 3; i++) { P[v * 3 + i] = (float)q[i]; N[v * 3 + i] = (float)q[3 + i]; C[v * 3 + i] = c3[i]; } v++; } for (int e = 0; e < SIDES; e++) { I[c++] = (u16)(o + SIDES); I[c++] = (u16)(o + (e + 1) % SIDES); I[c++] = (u16)(o + e); } }
  return sited::stand(T, START_, {nv, P, N, 0, C, I, c, 2, {}}, UNIT);
}
static void make(Sited& T, const ::Track& track) {
  T.from = (void*)&track; const int tier = stood::tier(T); Figures F; figures(T, F, FINE[tier] > 0);
  for (int k = 0; k < raceway::STANDS + raceway::BAYS; k++) { float b[6], *R = anew<float>(480 * 16); /* (its own: read when the frame is drawn) */ const int n = people(k, R, b); if (!n) continue; if (F.on) seated(T, F, R, n, b, FINE[tier], PLAIN[tier], MOVING[tier]); const int i = sited::stand(T, CARDS_, cards(R, n), UNIT, false); T.band(i, b, F.on ? MOVING[tier] : 0, SEATED[tier]); }
  nets(T, tier); screen(T); T.reds = startLamps(T, 0, 1, 0, 5, 0x00d840); for (int k = 0; k < 5; k++) startLamps(T, 1, 3, k, k + 1, 0xf01408);
  { const int n = track.nLight * 2; float *P = anew<float>(n * 3 + 1), *C = anew<float>(n * 3 + 1); for (int k = 0; k < n; k++) { const auto& l = track.light[k >> 1]; const double y = l.y + (k & 1 ? 19.4 : 20.6); P[k * 3] = (float)(l.x + l.az * .8); P[k * 3 + 1] = (float)y; P[k * 3 + 2] = (float)(l.z - l.ax * .8); C[k * 3] = 1; C[k * 3 + 1] = .97f; C[k * 3 + 2] = .9f; } lamps(T, L_NIGHT, n, P, C); }
}
} } }

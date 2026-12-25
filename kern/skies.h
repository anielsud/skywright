// The sky, the clouds, the rain and snow, and the sun's flare, drawn whole (kern/pen.h). What each draws: the sky's table (baked by the renderer
// from the light) and the dome that reads it, from high up the planet in the dome, the land melting into it and the sea of cloud;
// the cumulus puffs, laid out, lit, wrapped round the camera and sorted here; the overcast decks; the drops, moved here; the flare.
// A layer's numbers are the frame's (kern/air.h, cells of AirOut) and its own; what it is told each frame goes in st (show.h), laid out as
// its struct says. How they are set up: setup.h. Each parameter is sent when it differs from what the instance has (record.h Look). tools/test/airdraw.js has the
// JavaScript these were ported from beside them (tools/test/ref/sky/).
#pragma once
#include "weather.h"
#include "stage.h"
#include "people.h"
namespace game {
#define AIR(k) (i32)(__builtin_offsetof(AirOut, k) / 4)
#define HAZE_OF(m) {par::m::fogLin, 4, 4, AIR(fogLin)}, {par::m::fogMode, 4, 4, AIR(fogMode)}, {par::m::fogSun, 4, 4, AIR(fogSun)}, {par::m::fogLA, 3, 3, AIR(fogLA)}, {par::m::fogLB, 3, 3, AIR(fogLB)}, {par::m::fogLC, 3, 3, AIR(fogLC)}, \
  {par::m::fogLP, 3, 3, AIR(fogLP)}, {par::m::fogLZ, 3, 3, AIR(fogLZ)}, {par::m::fogLExt, 3, 3, AIR(fogLExt)}, {par::m::fogLGlow, 3, 3, AIR(fogLGlow)}, {par::m::fogLSF, 4, 4, AIR(fogLSF)}, {par::m::fogLH, 4, 4, AIR(fogLH)}
enum { T_MAT3 = 14, T_MAT4 = 15 }; // (a parameter's kind: gfx.js PARAM; 1-4: so many floats)
static const int SEE_THROUGH = 40; static const u32 AROUND = LINEAR | 1 << 4; // (layers.js ORDER.transparent; a table that goes round one way only)
enum { LINES = 1, POINTS = 0 };
#define ENTS(a) a, (int)(sizeof(a) / sizeof(Ent))

// what each of these layers is: a Kit, the frame's air, its instances' parameters, what the page told it
struct Aloft : Kit {
  Air* A; bool made; double st[64]; Row<Look*> looks;
  Look* look(u32 mi, const Ent* e, int k, int own) { Look* l = newLook(mi, e, k, own); looks.push(l); return l; }
  void send(Look* l) { l->send(PEN.t, (const float*)&A->o); }
  static void put(float* o, const double* v, int k) { for (int i = 0; i < k; i++) o[i] = (float)v[i]; }
  using Kit::put;
  // a texel of one colour, where a picture hasn't come yet or there's none
  u32 texel(u8 v, int format = RGBA8) { const u32 t = texture(1, 1, format); u8* p = anew<u8>(4); p[0] = p[1] = p[2] = p[3] = v; texels(t, 1, 1, p, 4); return t; }
};
template <class T> static T* aloft(Air* A) { T* t = (T*)halloc(sizeof(T)); memset((void*)t, 0, sizeof(T)); t->A = A; return t; }
// a triangle over all the screen; a flat square of side 1
static u32 screenful(Kit& K) {
  static const float P[9] = {-1, 3, 0, -1, -1, 0, 3, -1, 0}, U[6] = {0, 2, 0, 0, 2, 0}; static const u16 I[3] = {0, 1, 2}; static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}};
  const Buf B[2] = {{P, sizeof P}, {U, sizeof U}}; return K.mesh(3, A, 2, B, 2, I, 3, {{0, 0, 0}, {1, 1, 1}});
}
static const Attr AT3[1] = {{POSITION, 0, F32 | 2, 0, 0, 12}};

// ---- the sky's table (192 x 320, sky_lut.mat): the sky by direction, seen from the ground and, up high, from the camera's height. Drawn by views of its
// own when the light changes. One a World, held by what reads it (the dome, the decks, the sea of cloud: setup.h), and
// brought up to date by whichever of them is drawn first
static const int LUT_W = 192, LUT_H = 320;
// a curve in c, the cosine of the angle from the sun: a + b c + k c^2 + p max(c, 0)^8, by least squares, of three colours
struct Fit {
  double M[4][4], V[4][3];
  void add(double c, const double* col) { const double q = hi(c, 0), q2 = q * q, q4 = q2 * q2, p[4] = {1, c, c * c, q4 * q4}; for (int i = 0; i < 4; i++) { for (int j = 0; j < 4; j++) M[i][j] += p[i] * p[j]; for (int k = 0; k < 3; k++) V[i][k] += p[i] * col[k]; } }
  bool solve(double* o) {
    for (int c = 0; c < 4; c++) {
      int b = c; for (int r = c + 1; r < 4; r++) if (ab(M[r][c]) > ab(M[b][c])) b = r;
      if (!(ab(M[b][c]) > 1e-12)) return false; for (int k = 0; k < 4; k++) { const double t = M[c][k]; M[c][k] = M[b][k]; M[b][k] = t; } for (int k = 0; k < 3; k++) { const double t = V[c][k]; V[c][k] = V[b][k]; V[b][k] = t; }
      for (int r = 0; r < 4; r++) if (r != c) { const double f = M[r][c] / M[c][c]; for (int k = c; k < 4; k++) M[r][k] -= f * M[c][k]; for (int k = 0; k < 3; k++) V[r][k] -= f * V[c][k]; }
    }
    for (int i = 0; i < 4; i++) for (int k = 0; k < 3; k++) { o[i * 3 + k] = V[i][k] / M[i][i]; if (!__builtin_isfinite(o[i * 3 + k])) return false; } return true;
  }
};
struct SkyTable : Kit {
  Air* air; Weather* w; i32 users; u32 no, asked; double told; float hz[LUT_W * 4]; struct Row_ { double gen, km, turn; } ask[8]; // (asked: the bakes read back so far, ask: the last of them: of which light, from how high, where the sun was; told: the light the World has had the colours of; hz: a horizon come, its zenith not yet)
  u32 tex[2], view[2], mi[2]; i32 at, made, fitted; double gen, bakes, primed, ring[15]; // (at: which one the dome reads; gen, bakes: the light and the World's bakes it was last made for; ring: Air's ringA .. ringZ)
  void make() {
    static const int SEE[2] = {128, 64}; const u32 tri = screenful(*this); // (layers.js BITS.offscreen, offscreenHigh: two, so two bakes in a frame don't draw each other's)
    for (int k = 0; k < 2; k++) { tex[k] = texture(LUT_W, LUT_H, RGBA16F, 1, ON_TARGET); mi[k] = Kit::mi(mat::sky_lut); view[k] = Kit::view(target(tex[k]), SEE[k], false); How w; w.bits = SEE[k]; w.cull = false; show(draw(tri, mi[k], w), true); }
    made = 1; gen = bakes = primed = -1;
  }
  void bake(int k, const double* s, double haze, double exposure, double km) { put(mi[k], par::sky_lut::sunHaze, (float)s[0], (float)s[1], (float)s[2], (float)haze); put(mi[k], par::sky_lut::expAlt, (float)exposure, (float)km, 0, 0); once(view[k]); }
  // From the weather's gen (another light), bakes and bakedAt (the height asked for, km; 0.6: the ground's). What was made, for
  // the page to read back: 1 the ground's (its horizon and zenith rows), 2 the high one's, from `km` (its row that looks down: at 4 km or more). On the
  // ground the high one is made once a light, from 20 km, for the haze seen on the climb
  int frame(const Weather& W, double& km) {
    const WeatherNums& w = W.s; const double a[7] = {w.gen, w.bakes, w.bakedAt, w.sunDir.x, w.sunDir.y, w.sunDir.z, w.haze}; static const double EXPOSURE = 13; // (radiance to the scene's units: the noon horizon about the old fog's colour)
    if (!made) make(); int did = 0; const bool up = a[2] != 0.6;
    if (a[0] != gen) { gen = a[0]; bake(0, a + 3, a[6], EXPOSURE, 0.6); did = 1; }
    km = up && a[1] != bakes ? a[2] : !up && gen != primed ? 20 : 0; if (km > 0) { bake(1, a + 3, a[6], EXPOSURE, km); if (km >= 4) did |= 2; }
    if (!up || a[1] != bakes) primed = gen; bakes = a[1]; at = up; return did;
  }
  // the frame's, for a reader K whose records these go among: made again if the light or the height has changed, and what the World wants to know of it asked back (an answer comes a frame or two later: came)
  enum { READS = 0x40000000, HORIZON = 0, ZENITH, DOWN }; // (a question's number: past any of the page's, then which table, which of its bakes, which row)
  static int rowOf(double el) { return (int)lo(191, 96 + jround(__builtin_sqrt(fsin(el)) * 96 - 0.5)); } // (the rows are 192, from straight down to straight up: gfx/materials/sky_lut.mat)
  void due(Kit& K, Air* A) {
    const WeatherNums& s = w->s; if (made && s.gen == gen && s.bakes == bakes) return; if (!live()) { for (auto& r : has) r.n = 0; vis.n = 0; age = PEN.age; made = 0; } air = A; if (s.gen != gen) give(A);
    double km; const int did = frame(*w, km); end(); for (int k = 0; k < 9; k++) K.n[k] += n[k]; memset(n, 0, sizeof n); if (!did) return;
    const u32 q = ++asked; ask[q & 7] = {s.gen, km, jatan2(s.sunDir.z, s.sunDir.x)}; if (did & 1) { row(q, HORIZON, 0, rowOf(0.035)); row(q, ZENITH, 0, rowOf(1.3)); } if (did & 2) row(q, DOWN, 1, 95 - (int)jround(__builtin_sqrt(0.4) * 96 - 0.5));
  }
  void row(u32 q, int what, int k, int y) { u32* p = PEN.t.rec(R_READ, 6); p[0] = READS | no << 24 | (q & 0x3fffff) << 2 | (u32)what; p[1] = has[TARGET].p[k]; p[2] = 0; p[3] = (u32)y; p[4] = LUT_W; p[5] = 1; }
  // a row read back: d, 4 numbers a texel. -> whether the World's light is to be made again of it: only when it has settled on this bake (while it keeps changing, the World's next light takes these)
  bool came(u32 id, const float* d) {
    const int what = (int)(id & 3); const u32 q = id >> 2 & 0x3fffff; if ((asked - q & 0x3fffff) >= 8) return false; const Row_& a = ask[q & 7]; WeatherNums& s = w->s;
    if (what == HORIZON) { memcpy(hz, d, sizeof hz); return false; } if (what == DOWN) { if (a.gen == s.gen) down(air, d, a.km, a.turn); return false; } if (a.gen <= told) return false; /* (an older one arriving late) */
    told = a.gen; double o[6]; if (rows(air, hz, d, jatan2(s.sunDir.z, s.sunDir.x), o)) { s.horizon = {o[0], o[1], o[2]}; s.zenith = {o[3], o[4], o[5]}; } return a.gen == s.gen;
  }
  // Low's haze has no table (kern/air.h haze): the sky just above the horizon all round, squashed out of bloom's range, as a curve, and the zenith's mean. out: the two
  // rows' means, for the World's light. hz, zn: the rows, as read back
  static void soft(const float* p, double* o) { const double k = 1 / (1 + hi(hi(p[0], p[1]), p[2]) * 0.25); for (int c = 0; c < 3; c++) o[c] = p[c] * k; }
  static double from(int x, double sa) { return fcos(((x + 0.5) / LUT_W - 0.5) * 2 * PI - sa); } // (the cosine of a column's angle from the sun's)
  bool rows(Air* A, const float* hz, const float* zn, double sa, double* out) {
    Fit F = {}; double z[3] = {}, o[15]; for (int c = 0; c < 6; c++) out[c] = 0;
    for (int x = 0; x < LUT_W; x++) { const float *p = hz + x * 4, *q = zn + x * 4; double s[3]; for (int c = 0; c < 3; c++) { out[c] += p[c]; out[3 + c] += q[c]; } soft(p, s); F.add(from(x, sa), s); soft(q, s); for (int c = 0; c < 3; c++) z[c] += s[c] / LUT_W; }
    for (int c = 0; c < 6; c++) { out[c] /= LUT_W; if (!__builtin_isfinite(out[c])) return false; }
    if (F.solve(o)) { memcpy(o + 12, z, 24); memcpy(ring, o, sizeof ring); fitted = 1; give(A); } return true;
  }
  void give(Air* A) const { if (fitted) memcpy(A->in.ringA, ring, sizeof ring); }
  // the haze over the ground from high up: one row that looks down (0.4 down for 1 along): its colour, L / (1 - T), as a curve, and the air column's depth
  static void down(Air* A, const float* g, double km, double sa) {
    static const double POW[3] = {0.4279, 1, 2.4414}; Fit F = {}; double tau = 0, o[14];
    for (int x = 0; x < LUT_W; x++) { const float* p = g + x * 4; const double t = lo(hi(p[3], 1e-3), 0.999); double s[3]; for (int c = 0; c < 3; c++) s[c] = p[c] / hi(1 - (c == 1 ? t : fpow(t, POW[c])), 1e-3); F.add(from(x, sa), s); tau -= flog(t); }
    if (!F.solve(o)) return; o[12] = tau / LUT_W * 0.4 / hi(1 - fexp(-km / 8), 1e-3); o[13] = km; if (__builtin_isfinite(o[12])) memcpy(A->in.spA, o, sizeof o);
  }
};
// a reader of the table: its texture, bound again when it is the other one
struct Reads { u32 is; bool now(const SkyTable* T, u32 none) { const u32 t = T->made ? T->tex[T->at] : none; if (t == is) return false; is = t; return true; } };

// ---- the dome: a ball round the camera at the far plane, coloured by the table at its corners; from high up the planet is in it (sky_low_space), and a sheet under
// the camera melts the land into that (sky_low_melt). Not seen under an overcast, where the clear colour is the sky
struct Dome : Aloft {
  static const int ACROSS = 96, DOWN = 48;
  SkyTable* T; Reads R; const Stage* S; u32 mi[3], ball, sheet, grey, has_; Look* L[3]; i32 worn; // (has_: the pictures bound so far)
  void make() {
    const int nv = (ACROSS + 1) * (DOWN + 1); float* P = anew<float>(nv * 3); u16* I = anew<u16>(ACROSS * DOWN * 6); int k = 0, m = 0;
    for (int j = 0; j <= DOWN; j++) for (int i = 0; i <= ACROSS; i++) { const double u = (double)i / ACROSS * PI * 2, v = (double)j / DOWN * PI, s = fsin(v); P[k++] = (float)(-1000 * fcos(u) * s); P[k++] = (float)(1000 * fcos(v)); P[k++] = (float)(1000 * fsin(u) * s); }
    for (int j = 0; j < DOWN; j++) for (int i = 0; i < ACROSS; i++) { const int b = j * (ACROSS + 1) + i, a = b + 1, c = b + ACROSS + 1, d = c + 1; if (j) { I[m++] = (u16)a; I[m++] = (u16)b; I[m++] = (u16)d; } if (j != DOWN - 1) { I[m++] = (u16)b; I[m++] = (u16)c; I[m++] = (u16)d; } }
    const Buf B[1] = {{P, (u32)(nv * 12)}}; const u32 mesh = Kit::mesh(nv, AT3, 1, B, 1, I, m, {{0, 0, 0}, {1000, 1000, 1000}});
    static const float SP[12] = {-1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1}; static const u16 SQ[6] = {0, 2, 1, 0, 3, 2}; const Buf SB[1] = {{SP, sizeof SP}}; const u32 flat = Kit::mesh(4, AT3, 1, SB, 1, SQ, 6, {{0, 0, 0}, {1, 1, 1}});
    static const int M[3] = {mat::sky_low, mat::sky_low_space, mat::sky_low_melt}; grey = texel(150, SRGBA8);
    for (int q = 0; q < 3; q++) {
      const u32 i = mi[q] = Kit::mi(M[q]); tex(i, par::sky_low::moonTex, grey, MIPS | aniso(2)); put(i, par::sky_low::exposure, 1); // (three's toneMappingExposure: 1)
      put(i, par::sky_low::fogLin, 0, 0, 0, 0); put(i, par::sky_low::fogMode, 0, 0, 0, 0); put(i, par::sky_low::fogLH, 0, 0, 0, 0); const float one[3] = {1, 1, 1}; put3(i, par::sky_low::fogLExt, one); // (declared with the haze, not read by the sky)
      if (q) { tex(i, par::sky_low::earthDay, grey, LINEAR); tex(i, par::sky_low::earthLights, grey, LINEAR); }
    }
#define SKY_OF {par::sky_low::sunDir, 3, 3, AIR(sunDir)}, {par::sky_low::sunDisc, 3, 3, AIR(sunDisc)}, {par::sky_low::stars, 1, 1, AIR(stars)}, {par::sky_low::grey, 1, 1, AIR(grey)}, {par::sky_low::greyCol, 3, 3, AIR(greyCol)}, {par::sky_low::uTime, 1, 1, AIR(uTime)}, {par::sky_low::space, 1, 1, AIR(space)}, \
      {par::sky_low::moonDir, 3, 3, AIR(moonDir)}, {par::sky_low::moonLit, 3, 3, AIR(moonLit)}, {par::sky_low::moonCol, 3, 3, AIR(moonCol)}, {par::sky_low::moonGlow, 3, 3, AIR(moonGlow)}, {par::sky_low::moonSky, 3, 3, AIR(moonSky)}, {par::sky_low::moonR, 1, 1, AIR(moonR)}, {par::sky_low::fogSun, 4, 4, AIR(fogSun)}, \
      {par::sky_low::fogLSF, 4, 4, AIR(skyLSF)}, {par::sky_low::fogLA, 3, 3, AIR(fogLA)}, {par::sky_low::fogLB, 3, 3, AIR(fogLB)}, {par::sky_low::fogLC, 3, 3, AIR(fogLC)}, {par::sky_low::fogLP, 3, 3, AIR(fogLP)}, {par::sky_low::fogLZ, 3, 3, AIR(fogLZ)}, {par::sky_low::fogLGlow, 3, 3, AIR(fogLGlow)}
#define PLANET_IN {par::sky_low::planetCam, 3, 3, AIR(planetCam)}, {par::sky_low::planetC, 1, 1, AIR(planetC)}, {par::sky_low::toEcef, T_MAT3, 9, AIR(toEcef)}, {par::sky_low::cloudCov, 1, 1, AIR(cloudCov)}, {par::sky_low::cloudOff, 2, 2, AIR(cloudOff)}, {par::sky_low::sunLight, 3, 3, AIR(sunLight)}, {par::sky_low::planetAmb, 3, 3, AIR(planetAmb)}, {par::sky_low::fogEnd, 1, 1, AIR(fogEnd)}
    static const Ent NEAR[] = {{par::sky_low::clipFromDir, T_MAT4, 16, AIR(clip)}, SKY_OF}, HIGH[] = {{par::sky_low::clipFromDir, T_MAT4, 16, AIR(clip)}, SKY_OF, PLANET_IN}, MELT[] = {SKY_OF, PLANET_IN, {par::sky_low::melt, 2, 2, AIR(melt)}, {par::sky_low::clipFromDir, T_MAT4, 16, AIR(meltClip)}, {par::sky_low::scale, 3, 3, AIR(meltScale)}};
    L[0] = look(mi[0], ENTS(NEAR), 0); L[1] = look(mi[1], ENTS(HIGH), 0); L[2] = look(mi[2], ENTS(MELT), 0);
    How w; w.cull = false; ball = draw(mesh, mi[0], w); w.order = SEE_THROUGH; sheet = draw(flat, mi[2], w); rank(sheet, SEE_THROUGH, 1); made = true; // (over the land and the water, under the sea of cloud)
  }
  void frame(bool on) {
    begin(); T->due(*this, A); if (!made) make(); const int up = A->up; static const int P[4] = {par::sky_low::moonTex, par::sky_low::earthDay, par::sky_low::earthLights, par::sky_low::noiseTex}; // (stage.h pic::moon ..; the moon's and the Earth's as they come)
    for (int k = 0; k < 4; k++) if (!(has_ >> k & 1) && S->has(k)) { has_ |= 1u << k; for (int q = k == pic::moon ? 0 : 1; q < 3; q++) tex(mi[q], P[k], S->pic(k), S->read(k)); }
    if (R.now(T, grey)) for (const u32 i : mi) tex(i, par::sky_low::skyLUT, R.is, AROUND);
    if ((up > 0) != worn) { worn = up > 0; wear(ball, mi[worn]); }
    send(L[worn]); if (up > 1) send(L[2]); show(ball, on && A->w->s.domeOn); show(sheet, on && up > 1); end();
  }
};

// ---- the sea of cloud from high up (cloudsea_low.mat): a level square kept under the camera, 48 x 48 so that the haze at its corners follows the distance.
struct CloudSea : Aloft {
  static const int N = 48; SkyTable* T; Reads R; u32 mi, d, none, noise, how; Look* L; float at[4];
  void make() {
    float* P = anew<float>((N + 1) * (N + 1) * 3); u16* I = anew<u16>(N * N * 6); int k = 0; for (int j = 0; j <= N; j++) for (int i = 0; i <= N; i++) { P[k++] = (float)((double)i / N - 0.5); P[k++] = 0; P[k++] = (float)((double)j / N - 0.5); }
    k = 0; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { const u16 a = (u16)(j * (N + 1) + i), b = a + 1, c = a + N + 1, e = c + 1; I[k++] = a; I[k++] = c; I[k++] = b; I[k++] = b; I[k++] = c; I[k++] = e; }
    const Buf B[1] = {{P, (N + 1) * (N + 1) * 12}}; const u32 mesh = Kit::mesh((N + 1) * (N + 1), AT3, 1, B, 1, I, k, {{0, 0, 0}, {0.5f, 0.01f, 0.5f}}); mi = Kit::mi(mat::cloudsea_low); none = texel(0); tex(mi, par::cloudsea_low::noiseTex, noise, how);
    static const Ent E[] = {{par::cloudsea_low::fogSpace, 1, 1, ~0}, {par::cloudsea_low::fogEnd, 1, 1, ~1}, {par::cloudsea_low::off, 2, 2, ~2}, {par::cloudsea_low::cov, 1, 1, ~4}, {par::cloudsea_low::alpha, 1, 1, ~5}, {par::cloudsea_low::sunDir, 3, 3, ~6}, {par::cloudsea_low::sunLight, 3, 3, ~9}, {par::cloudsea_low::planetAmb, 3, 3, ~12}};
    L = look(mi, ENTS(E), 15); How w; w.cull = false; w.order = SEE_THROUGH; d = draw(mesh, mi, w); rank(d, SEE_THROUGH, 2); made = true; // (over the clouds and the decks as they fade out)
  }
  void frame(bool on) {
    begin(); T->due(*this, A); const WeatherNums& s = A->w->s; on = on && s.sheetK > 0.001; if (!made) make(); if (R.now(T, none)) tex(mi, par::cloudsea_low::skyLUT, R.is, AROUND);
    if (on) {
      float q[4]; put(q, &s.sheet.x, 3); put(q + 3, &s.sheetSize, 1); if (differ(q, at, 4)) { memcpy(at, q, 16); const float m[16] = {q[3], 0, 0, 0, 0, 1, 0, 0, 0, 0, q[3], 0, q[0], q[1], q[2], 1}; place(d, m); }
      float* o = L->own; const AirIn& a = A->in; put(o, a.high, 1); put(o + 1, a.fogEnd, 1); put(o + 2, a.cloudOff, 2); put(o + 4, a.cloudCov, 1); put(o + 5, &s.sheetK, 1); put(o + 6, a.skySun, 3); put(o + 9, a.sunLight, 3); put(o + 12, a.planetAmb, 3); send(L);
    }
    show(d, on); end();
  }
};

// ---- the cumulus drawn (kern/clouds.h): a square a puff, turned to the camera by the material. The light's direction and colour, the sky's on their tops and bases, how solid they are: the weather's
struct Cumulus : Aloft {
  CloudField* F; u32 atlas, mi, d, set; Look* L; i32 ver, count; double last[3];
  void make() {
    static const float P[12] = {-0.5f, 0.5f, 0, 0.5f, 0.5f, 0, -0.5f, -0.5f, 0, 0.5f, -0.5f, 0}, U[8] = {0, 1, 1, 1, 0, 0, 1, 0}; static const u16 I[6] = {0, 2, 1, 2, 3, 1}; static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}};
    const Buf B[2] = {{P, sizeof P}, {U, sizeof U}}; const u32 mesh = Kit::mesh(4, V, 2, B, 2, I, 6, {{0, 0, 0}, {1, 1, 1}}); mi = Kit::mi(mat::cloud_low); tex(mi, par::cloud_low::map, atlas, MIPS); put(mi, par::cloud_low::exposure, 1);
    static const Ent E[] = {{par::cloud_low::camRight, 3, 3, ~0}, {par::cloud_low::camUp, 3, 3, ~3}, {par::cloud_low::sunDir, 3, 3, ~6}, {par::cloud_low::sunCol, 3, 3, ~9}, {par::cloud_low::ambTop, 3, 3, ~12}, {par::cloud_low::ambBottom, 3, 3, ~15}, {par::cloud_low::opacity, 1, 1, ~18}, HAZE_OF(cloud_low)};
    L = look(mi, ENTS(E), 19); How w; w.cull = false; d = draw(mesh, mi, w); rank(d, SEE_THROUGH, 5); set = Kit::set(d, F->cap, 4, par::cloud_low::sgInstances, 0, {{0, 0, 0}, {1, 1, 1}}); ver = -1; made = true; // (they are all round the camera: never out of view)
  }
  void frame(bool on) {
    begin(); if (!made) make(); const WeatherNums& s = A->w->s; on = on && s.cloudK > 0.001;
    if (on) {
      const double *e = A->in.eye, *V = A->in.V, x = e[0] - last[0], y = e[1] - last[1], z = e[2] - last[2];
      if (F->ver != ver || x * x + y * y + z * z > 25 * 25) { memcpy(last, e, 24); ver = F->ver; if (F->n) records(set, 0, F->n, 4, F->sorted(e)); if (F->n != count) Kit::count(set, count = F->n); }
      float* o = L->own; for (int k = 0; k < 3; k++) { o[k] = (float)V[k * 4]; o[3 + k] = (float)V[k * 4 + 1]; } put(o + 6, &s.lightDir.x, 3); put(o + 9, &s.cSun.x, 3); put(o + 12, &s.cTop.x, 3); put(o + 15, &s.cBottom.x, 3); put(o + 18, &s.cloudK, 1); send(L);
    }
    show(d, on); end();
  }
};

// ---- the overcast: two layers of cloud (deck_low.mat), squares 60 km a side kept under the camera, the nearer drawn last (under the clouds, or over them seen from above)
struct Decks : Aloft {
  SkyTable* T; Reads R; u32 mi[2], d[2], none, noise, how; Look* L[2]; float at[2][3]; i32 rk[2];
  void make() {
    static const float S = 30000, P[12] = {-S, S, 0, S, S, 0, -S, -S, 0, S, -S, 0}; static const u16 I[6] = {0, 2, 1, 2, 3, 1}; const Buf B[1] = {{P, sizeof P}}; const u32 mesh = Kit::mesh(4, AT3, 1, B, 1, I, 6, {{0, 0, 0}, {S, S, 1}}); none = texel(0);
    static const Ent E[] = {{par::deck_low::deck, 4, 4, ~0}, {par::deck_low::below, 3, 3, ~4}, {par::deck_low::lit, 3, 3, ~7}, {par::deck_low::amb, 3, 3, ~10}, {par::deck_low::sunDir, 3, 3, ~13}, {par::deck_low::hfog, 4, 4, ~16}, {par::deck_low::fogSunDir, 3, 3, ~20}, {par::deck_low::fogSunColor, 3, 3, ~23}, {par::deck_low::fogExtMix, 4, 4, ~26}};
    for (int k = 0; k < 2; k++) { mi[k] = Kit::mi(mat::deck_low); tex(mi[k], par::deck_low::noiseTex, noise, how); put(mi[k], par::deck_low::exposure, 1); const float white[3] = {1, 1, 1}; put3(mi[k], par::deck_low::fogColor, white); L[k] = look(mi[k], ENTS(E), 30); d[k] = draw(mesh, mi[k]); rk[k] = -1; at[k][0] = __builtin_nanf(""); }
    made = true;
  }
  // how far off its middle is, as the screen's depth has it
  double depth(const double* p) const { const double *V = A->in.V, *P = A->in.P; double v[4], z = 0, w = 0; for (int r = 0; r < 4; r++) v[r] = V[r] * p[0] + V[4 + r] * p[1] + V[8 + r] * p[2] + V[12 + r]; for (int c = 0; c < 4; c++) { z += P[c * 4 + 2] * v[c]; w += P[c * 4 + 3] * v[c]; } return z / w; }
  void frame(bool on) {
    begin(); T->due(*this, A); if (!made) make(); if (R.now(T, none)) for (const u32 i : mi) tex(i, par::deck_low::skyLUT, R.is, AROUND);
    const AirIn& a = A->in; const WeatherNums& s = A->w->s; const double y = A->w->deckY(), at_[2][3] = {{s.deckX, y, s.deckZ}, {s.deckX, y + 250, s.deckZ}}; const int near = depth(at_[0]) <= depth(at_[1]) ? 0 : 1;
    for (int k = 0; k < 2; k++) { const double solid = s.deckOp * (k ? 0.9 : 1) * s.cloudK; const bool see = on && solid > 0.01; show(d[k], see); if (!see) continue;
      float q[3]; put(q, at_[k], 3); if (differ(q, at[k], 3)) { memcpy(at[k], q, 12); const float m[16] = {1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, q[0], q[1], q[2], 1}; place(d[k], m); }
      const int r = (s.over ? 3 : 1) * 2 + (k == near); if (r != rk[k]) rank(d[k], SEE_THROUGH, rk[k] = r);
      float* o = L[k]->own; o[0] = (float)s.offX; o[1] = (float)s.offZ; o[2] = (float)solid; o[3] = (float)k; put(o + 4, &s.deckBelow.x, 3); put(o + 7, &s.deckLit.x, 3); put(o + 10, &s.deckAmb.x, 3); put(o + 13, a.skySun, 3); put(o + 16, a.base, 1); put(o + 17, a.falloff, 1); put(o + 18, a.dens, 1); put(o + 19, a.fogEnd, 1); put(o + 20, a.fogSunDir, 3); put(o + 23, a.glow, 3); put(o + 26, a.ext, 3); put(o + 29, a.skyMix, 1); send(L[k]); }
    end();
  }
};

// ---- the rain (lines a pixel wide) and the snow (points): drops in a box round the camera, 120 x 80 x 120 m, moved by their fall, the wind and the camera's own way.
// How far they fell since they were last drawn, and how many: weather.h Shower. st: a flake's size, half the picture's height
struct Drops : Aloft {
  enum { DROPS = 5000 }; enum { SIZE, HALF };
  bool snow; u32 glow, mi, m, d; Look* L; i32 have; float at[DROPS][3];
  void scatter(u32 seed) { game::Rnd r{seed}; for (auto& p : at) { p[0] = (float)((r() - 0.5) * 120); p[1] = (float)((r() - 0.5) * 80); p[2] = (float)((r() - 0.5) * 120); } }
  void make() {
    mi = Kit::mi(snow ? mat::precip_low_snow : mat::precip_low_rain); put(mi, par::precip_low::exposure, 1); only(mi, 2)[2] = (u32)!snow << 8; tex(mi, par::precip_low::map, snow ? glow : texel(255), snow ? MIPS : LINEAR);
    static const Ent E[] = {{par::precip_low::color, 4, 4, ~0}, HAZE_OF(precip_low), {par::precip_low::pointSize, 2, 2, ~4}}; L = look(mi, E, snow ? 14 : 13, 6); made = true;
  }
  void frame(bool on) {
    begin(); Shower& f = snow ? A->w->snow : A->w->rain; on = on && f.on; const int k = f.many, each = snow ? 1 : 2;
    if (on && k > 0) {
      const bool first = !made; if (first) make(); const bool other = k != have;
      if (f.steps || other) {
        const double *mv = &f.move.x, *t = &f.tail.x, *e = A->in.eye, dt = f.dt, clock = A->w->s.t; static const double HALF_OF[3] = {60, 40, 60}; float* P = anew<float>(k * each * 3), *w = P;
        for (int i = 0; i < DROPS; i++) { float* p = at[i]; const bool drawn = i < k; const double sx = snow ? fsin(clock + i) * 0.8 * dt : 0, sz = snow ? fcos(clock * 0.7 + i) * 0.8 * dt : 0; p[0] = (float)(p[0] + mv[0] + sx); p[1] = (float)(p[1] + mv[1]); p[2] = (float)(p[2] + mv[2] + sz);
          for (int a = 0; a < 3; a++) { const double h = HALF_OF[a]; if (p[a] < -h) p[a] = (float)(p[a] + h * 2); else if (p[a] > h) p[a] = (float)(p[a] - h * 2); if (!drawn) continue; const double q = e[a] + p[a]; w[a] = (float)q; if (!snow) w[3 + a] = (float)(q - t[a]); } if (drawn) w += each * 3; } // (all of them move: it may rain harder)
        if (other) { // (a mesh of so many: how hard it rains changes with the weather, not in a frame)
          let(); u16* I = anew<u16>(k * each); for (int i = 0; i < k * each; i++) I[i] = (u16)i; const Buf B[1] = {{P, (u32)(k * each * 12)}}; m = Kit::mesh(k * each, AT3, 1, B, 1, I, k * each, {{0, 0, 0}, {1, 1, 1}}, 2, snow ? POINTS : LINES); How h; h.cull = false; d = draw(m, mi, h); rank(d, SEE_THROUGH, snow); have = k;
        } else again(m, 0, P, (u32)(k * each * 12));
      }
      float* o = L->own; if (snow) o[0] = o[1] = o[2] = o[3] = 1; else { const V3 c = A->w->s.fogC * 1.15; put(o, &c.x, 3); o[3] = 0.35f; } if (snow) put(o + 4, st + SIZE, 2); send(L);
    }
    f.steps = 0; f.dt = 0; f.move = {}; if (d) show(d, on && k > 0); end();
  }
  void let() { drop(DRAW, d); drop(MESH, m); d = m = 0; }
};

// ---- the sun's flare on the lens (flare_low.mat): a triangle over the screen, while the sun is on it and seen. st: post-processing is on; where the sun is on
// the screen, how much of it is seen, the picture's shape; its colour; how much like film (src/post.js). To a thousandth: a sun that only trembles sends nothing
struct Flare : Aloft {
  u32 mi, d; Look* L;
  void make() { mi = Kit::mi(mat::flare_low); static const Ent E[] = {{par::flare_low::sun, 4, 4, ~0}, {par::flare_low::tint, 3, 3, ~4}, {par::flare_low::film, 1, 1, ~7}}; L = look(mi, ENTS(E), 8); How w; w.cull = false; d = draw(screenful(*this), mi, w); made = true; }
  void frame(bool on) { begin(); if (!made) make(); on = on && st[0] && st[3] > 0.001; if (on) { for (int k = 0; k < 8; k++) L->own[k] = (float)(jround(st[1 + k] * 1000) / 1000); send(L); } show(d, on); end(); }
};

static SkyTable* tableNew(Weather* w) { static u32 many; SkyTable* t = (SkyTable*)halloc(sizeof(SkyTable)); memset((void*)t, 0, sizeof *t); t->w = w; t->no = many++ & 63; t->told = -1; t->order = 47; t->bits = 1; return t; }
EX(aloftSt) double* aloftSt(Aloft* a) { return a->st; } // (the water's, the streams': their layers are the page's yet: src/skyK.js)
EX(aloftFree) void aloftFree(Aloft* a) { for (int k = 0; k < a->looks.n; k++) hfree(a->looks.p[k]); hfree(a->looks.p); a->free(); hfree(a); }

// ---- the clouds' field, for the page (src/weatherK.js)
EX(cloudsNew) CloudField* cloudsNew(int cap) { CloudField* f = (CloudField*)halloc(sizeof(CloudField)); memset((void*)f, 0, sizeof *f); f->cap = cap; f->p = (CloudField::Puff*)halloc(cap * sizeof(CloudField::Puff)); f->order = (i32*)halloc(cap * 4); return f; }
EX(cloudsFree) void cloudsFree(CloudField* f) { hfree(f->p); hfree(f->order); hfree(f->c.p); hfree(f); }
EX(cloudsAt) double* cloudsAt(CloudField* f) { return (double*)f->c.p; } // (8 numbers a cloud: x y z r, r upwards, base, top, its puffs)
EX(cloudsCount) int cloudsCount(CloudField* f) { return f->n; }
EX(cloudsIn) double cloudsIn(CloudField* f, double x, double y, double z) { return f->in(x, y, z); }
}

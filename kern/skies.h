// The sky, the clouds, the rain and snow, and the sun's flare, drawn whole (kern/pen.h). What each draws: the sky's table (baked by the renderer
// from the light) and the dome that reads it, from high up the planet in the dome, the land melting into it and the sea of cloud;
// the cumulus puffs, laid out, lit, wrapped round the camera and sorted here; the overcast decks; the drops, moved here; the flare.
// A layer's numbers are the frame's (kern/air.h, cells of AirOut) and its own; what the page still has to tell (src/skyK.js) goes in st, laid out as
// its struct says. Each parameter is sent when it differs from what the instance has (record.h Look). tools/test/airdraw.js has the
// JavaScript these were ported from beside them (tools/test/ref/sky/).
#pragma once
#include "air.h"
#include "pen.h"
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
// own when the light changes. It outlives none of what reads it: the dome, the decks and the sea of cloud hold it together (src/skyK.js table)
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
  u32 tex[2], view[2], mi[2]; i32 at, made, fitted; double gen, bakes, primed, ring[15]; // (at: which one the dome reads; gen, bakes: the light and the World's bakes it was last made for; ring: Air's ringA .. ringZ)
  void make() {
    static const int SEE[2] = {128, 64}; const u32 tri = screenful(*this); // (layers.js BITS.offscreen, offscreenHigh: two, so two bakes in a frame don't draw each other's)
    for (int k = 0; k < 2; k++) { tex[k] = texture(LUT_W, LUT_H, RGBA16F, 1, ON_TARGET); mi[k] = Kit::mi(mat::sky_lut); view[k] = Kit::view(target(tex[k]), SEE[k], false); How w; w.bits = SEE[k]; w.cull = false; show(draw(tri, mi[k], w), true); }
    made = 1; gen = bakes = primed = -1;
  }
  void bake(int k, const double* s, double haze, double exposure, double km) { put(mi[k], par::sky_lut::sunHaze, (float)s[0], (float)s[1], (float)s[2], (float)haze); put(mi[k], par::sky_lut::expAlt, (float)exposure, (float)km, 0, 0); once(view[k]); }
  // a: the light's number, the World's bakes, the height asked for (km; 0.6: the ground's), the sun, the haze, the exposure (sky.js Atmosphere). What was made, for
  // the page to read back: 1 the ground's (its horizon and zenith rows), 2 the high one's, from `km` (its row that looks down: at 4 km or more). On the
  // ground the high one is made once a light, from 20 km, for the haze seen on the climb
  int frame(const double* a, double& km) {
    if (!made) make(); int did = 0; const bool up = a[2] != 0.6;
    if (a[0] != gen) { gen = a[0]; bake(0, a + 3, a[6], a[7], 0.6); did = 1; }
    km = up && a[1] != bakes ? a[2] : !up && gen != primed ? 20 : 0; if (km > 0) { bake(1, a + 3, a[6], a[7], km); if (km >= 4) did |= 2; }
    if (!up || a[1] != bakes) primed = gen; bakes = a[1]; at = up; return did;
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
// the camera melts the land into that (sky_low_melt). st: the dome is seen (the World's sky is hidden under an overcast, where the clear colour is the sky)
struct Dome : Aloft {
  enum { MOON, DAY, LIGHTS, NOISE, PICS }; static const int ACROSS = 96, DOWN = 48;
  SkyTable* T; Reads R; u32 mi[3], ball, sheet, grey, pic[PICS], how[PICS]; Look* L[3]; i32 worn, fresh; // (fresh: pictures given and not bound yet)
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
    begin(); if (!made) make(); const int up = A->up;
    if (fresh) { static const int P[PICS] = {par::sky_low::moonTex, par::sky_low::earthDay, par::sky_low::earthLights, par::sky_low::noiseTex}; for (int k = 0; k < PICS; k++) if (fresh >> k & 1) for (int q = k == MOON ? 0 : 1; q < 3; q++) tex(mi[q], P[k], pic[k], how[k]); fresh = 0; }
    if (R.now(T, grey)) for (const u32 i : mi) tex(i, par::sky_low::skyLUT, R.is, AROUND);
    if ((up > 0) != worn) { worn = up > 0; wear(ball, mi[worn]); }
    send(L[worn]); if (up > 1) send(L[2]); show(ball, on && st[0]); show(sheet, on && up > 1); end();
  }
};

// ---- the sea of cloud from high up (cloudsea_low.mat): a level square kept under the camera, 48 x 48 so that the haze at its corners follows the distance.
// st: seen, its middle, its side (m), how much of it there is (src/space.js)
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
    begin(); on = on && st[0]; if (!made) make(); if (R.now(T, none)) tex(mi, par::cloudsea_low::skyLUT, R.is, AROUND);
    if (on) {
      float q[4]; put(q, st + 1, 4); if (differ(q, at, 4)) { memcpy(at, q, 16); const float m[16] = {q[3], 0, 0, 0, 0, 1, 0, 0, 0, 0, q[3], 0, q[0], q[1], q[2], 1}; place(d, m); }
      float* o = L->own; const AirIn& a = A->in; put(o, a.high, 1); put(o + 1, a.fogEnd, 1); put(o + 2, a.cloudOff, 2); put(o + 4, a.cloudCov, 1); put(o + 5, st + 5, 1); put(o + 6, a.skySun, 3); put(o + 9, a.sunLight, 3); put(o + 12, a.planetAmb, 3); send(L);
    }
    show(d, on); end();
  }
};

// ---- the cumulus: clouds of puffs in a square of sky 26 km a side that wraps round the camera. The World asks it for its thermals (a cloud's
// middle, radius and base) and whether a point is in one (src/clouds.js CloudField); a layer draws it (Cumulus)
struct CloudField {
  struct Cloud { double x, y, z, r, ry, base, top; i32 first, count; };
  struct Puff { float x, y, z, size, turn, sprite, through, height, alpha, base, cx, cy, cz, flat; }; // (through: the light that gets to it; height: 0 the cloud's base, 1 its top; flat: the cloud's r / ry)
  i32 cap, n, ver; Puff* p; i32* order; Row<Cloud> c; // (order: far to near as last sorted: the next sort starts from it, so puffs as far off as each other keep their places)
  static double cl1(double v) { return lo(1, hi(0, v)); }
  // how many clouds (a 70th each), a storm's, an overcast's low scud, their base (m), 0.4 to 1: fewer and bigger puffs
  void layout(u32 seed, double clouds, bool storm, bool cover, double base, double detail) {
    game::Rnd r{seed}; const int want = (int)jround(clouds * 70 * lo(1, detail + 0.2)), was = n; c.n = 0; int k = 0; const double sizeK = 1 / sq(detail);
    for (int q = 0; q < want && k < cap - 8; q++) {
      const double cx = (r() - 0.5) * 26000, cz = (r() - 0.5) * 26000, big = 0.6 + r() * 1.1 * (storm ? 1.5 : 1), R = 380 * big, H = R * (0.75 + r() * 0.5) * (storm ? 2.6 : 1) * (cover ? 0.6 : 1), cb = base + (r() - 0.5) * 80;
      Cloud C = {cx, cb + H * 0.45, cz, R * 1.1, H * 0.6, cb, cb + H, k, 0}; const int np = (int)jround((18 + 30 * big) * detail);
      for (int i = 0; i < np && k < cap; i++) { // (more puffs low down: a broad base, a narrower top)
        const double f = fpow(r(), 1.4), rad = R * sq(hi(0.04, 1 - f * f)) * sq(r()), a = r() * PI * 2, size = R * (0.95 - 0.4 * f) * (0.75 + r() * 0.5) * sizeK * (storm ? 1.15 : 1), px = cx + fcos(a) * rad * 1.3, pz = cz + fsin(a) * rad, py = cb + f * H + size * 0.18;
        Puff& P = p[k++]; P.x = (float)px; P.y = (float)py; P.z = (float)pz; P.size = (float)size; P.turn = (float)(r() * 6.283); P.sprite = (float)fl(r() * 4); P.through = 1; P.height = (float)cl1((py - cb) / H); P.alpha = (float)(0.85 + r() * 0.15); P.base = (float)cb; P.cx = (float)cx; P.cy = (float)(cb + H * 0.3); P.cz = (float)cz; P.flat = (float)(R / H);
      }
      C.count = k - C.first; c.push(C);
    }
    n = k; if (n != was) for (int i = 0; i < n; i++) order[i] = i; ver++;
  }
  // the light that gets to each puff: a line from its middle towards the light, through the others of its cloud
  void light(double dx, double dy, double dz) {
    for (int q = 0; q < c.n; q++) { const Cloud& C = c.p[q]; const double sig = 2.8 / C.r; const int e = C.first + C.count;
      for (int i = C.first; i < e; i++) { Puff& P = p[i]; const double x = P.x, y = P.y, z = P.z; double od = P.size * 0.2;
        for (int j = C.first; j < e; j++) { if (j == i) continue; const Puff& Q = p[j]; const double rr = Q.size * 0.4, ex = Q.x - x, ey = Q.y - y, ez = Q.z - z, t = ex * dx + ey * dy + ez * dz; if (t <= 0) continue; const double d2 = ex * ex + ey * ey + ez * ez - t * t; if (d2 < rr * rr) od += 2 * sq(rr * rr - d2) * 0.5; }
        P.through = (float)(0.12 + 0.88 * fexp(-od * sig)); } }
    ver++;
  }
  static double round(double v, double c) { const double S = 26000, a = v - c + S / 2; return c + around1(a, S) - S / 2; }
  void wrap(double x, double z) {
    for (int q = 0; q < c.n; q++) { Cloud& C = c.p[q]; const double nx = round(C.x, x), nz = round(C.z, z), dx = nx - C.x, dz = nz - C.z; if (dx == 0 && dz == 0) continue; C.x = nx; C.z = nz; for (int i = C.first; i < C.first + C.count; i++) { Puff& P = p[i]; P.x = (float)(P.x + dx); P.z = (float)(P.z + dz); P.cx = (float)(P.cx + dx); P.cz = (float)(P.cz + dz); } }
    ver++;
  }
  // how deep in a cloud: 0 out of them, 1 in the middle of one
  double in(double x, double y, double z) const { double b = 0; for (int q = 0; q < c.n; q++) { const Cloud& C = c.p[q]; const double d = hyp3(x - C.x, (y - C.y) * (C.r / C.ry), z - C.z); if (d < C.r) b = hi(b, 1 - d / C.r); } return b; }
  // the puffs as cloud_low.mat reads them (16 numbers each), far to near, so the lit tops and the dark bases lie over each other rightly
  float* sorted(const double* e) {
    float* key = anew<float>(n); for (int i = 0; i < n; i++) { const double x = p[i].x - e[0], y = p[i].y - e[1], z = p[i].z - e[2]; key[i] = (float)(x * x + y * y + z * z); }
    msort(order, n, [&](i32 a, i32 b) { return key[a] > key[b]; }); float* o = anew<float>(n * 16), *w = o;
    for (int k = 0; k < n; k++, w += 16) { const float* s = (const float*)&p[order[k]]; memcpy(w, s, 24); w[6] = w[7] = 0; memcpy(w + 8, s + 6, 32); } return o;
  }
};
// the cumulus drawn: a square a puff, turned to the camera by the material. st: seen; the light's direction and colour, the sky's on their tops and bases, how solid they are (World.applyLighting, src/space.js)
struct Cumulus : Aloft {
  CloudField* F; u32 atlas, mi, d, set; Look* L; i32 ver, count; double last[3];
  void make() {
    static const float P[12] = {-0.5f, 0.5f, 0, 0.5f, 0.5f, 0, -0.5f, -0.5f, 0, 0.5f, -0.5f, 0}, U[8] = {0, 1, 1, 1, 0, 0, 1, 0}; static const u16 I[6] = {0, 2, 1, 2, 3, 1}; static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}};
    const Buf B[2] = {{P, sizeof P}, {U, sizeof U}}; const u32 mesh = Kit::mesh(4, V, 2, B, 2, I, 6, {{0, 0, 0}, {1, 1, 1}}); mi = Kit::mi(mat::cloud_low); tex(mi, par::cloud_low::map, atlas, MIPS); put(mi, par::cloud_low::exposure, 1);
    static const Ent E[] = {{par::cloud_low::camRight, 3, 3, ~0}, {par::cloud_low::camUp, 3, 3, ~3}, {par::cloud_low::sunDir, 3, 3, ~6}, {par::cloud_low::sunCol, 3, 3, ~9}, {par::cloud_low::ambTop, 3, 3, ~12}, {par::cloud_low::ambBottom, 3, 3, ~15}, {par::cloud_low::opacity, 1, 1, ~18}, HAZE_OF(cloud_low)};
    L = look(mi, ENTS(E), 19); How w; w.cull = false; d = draw(mesh, mi, w); rank(d, SEE_THROUGH, 5); set = Kit::set(d, F->cap, 4, par::cloud_low::sgInstances, 0, {{0, 0, 0}, {1, 1, 1}}); ver = -1; made = true; // (they are all round the camera: never out of view)
  }
  void frame(bool on) {
    begin(); if (!made) make(); on = on && st[0];
    if (on) {
      const double *e = A->in.eye, *V = A->in.V, x = e[0] - last[0], y = e[1] - last[1], z = e[2] - last[2];
      if (F->ver != ver || x * x + y * y + z * z > 25 * 25) { memcpy(last, e, 24); ver = F->ver; if (F->n) records(set, 0, F->n, 4, F->sorted(e)); if (F->n != count) Kit::count(set, count = F->n); }
      float* o = L->own; for (int k = 0; k < 3; k++) { o[k] = (float)V[k * 4]; o[3 + k] = (float)V[k * 4 + 1]; } put(o + 6, st + 1, 13); send(L);
    }
    show(d, on); end();
  }
};

// ---- the overcast: two layers of cloud (deck_low.mat), squares 60 km a side kept under the camera, the nearer drawn last. st, for each: its middle, how far
// the wind has carried it, how solid, 1 for the upper one, seen, its colours from below and above and its shade (17); then their place among what is
// see-through (under the clouds, or over them seen from above)
struct Decks : Aloft {
  enum { OF = 17 }; SkyTable* T; Reads R; u32 mi[2], d[2], none, noise, how; Look* L[2]; float at[2][3]; i32 rk[2];
  void make() {
    static const float S = 30000, P[12] = {-S, S, 0, S, S, 0, -S, -S, 0, S, -S, 0}; static const u16 I[6] = {0, 2, 1, 2, 3, 1}; const Buf B[1] = {{P, sizeof P}}; const u32 mesh = Kit::mesh(4, AT3, 1, B, 1, I, 6, {{0, 0, 0}, {S, S, 1}}); none = texel(0);
    static const Ent E[] = {{par::deck_low::deck, 4, 4, ~0}, {par::deck_low::below, 3, 3, ~4}, {par::deck_low::lit, 3, 3, ~7}, {par::deck_low::amb, 3, 3, ~10}, {par::deck_low::sunDir, 3, 3, ~13}, {par::deck_low::hfog, 4, 4, ~16}, {par::deck_low::fogSunDir, 3, 3, ~20}, {par::deck_low::fogSunColor, 3, 3, ~23}, {par::deck_low::fogExtMix, 4, 4, ~26}};
    for (int k = 0; k < 2; k++) { mi[k] = Kit::mi(mat::deck_low); tex(mi[k], par::deck_low::noiseTex, noise, how); put(mi[k], par::deck_low::exposure, 1); const float white[3] = {1, 1, 1}; put3(mi[k], par::deck_low::fogColor, white); L[k] = look(mi[k], ENTS(E), 30); d[k] = draw(mesh, mi[k]); rk[k] = -1; at[k][0] = __builtin_nanf(""); }
    made = true;
  }
  // how far off its middle is, as the screen's depth has it
  double depth(const double* p) const { const double *V = A->in.V, *P = A->in.P; double v[4], z = 0, w = 0; for (int r = 0; r < 4; r++) v[r] = V[r] * p[0] + V[4 + r] * p[1] + V[8 + r] * p[2] + V[12 + r]; for (int c = 0; c < 4; c++) { z += P[c * 4 + 2] * v[c]; w += P[c * 4 + 3] * v[c]; } return z / w; }
  void frame(bool on) {
    begin(); if (!made) make(); if (R.now(T, none)) for (const u32 i : mi) tex(i, par::deck_low::skyLUT, R.is, AROUND);
    const int near = depth(st) <= depth(st + OF) ? 0 : 1; const AirIn& a = A->in;
    for (int k = 0; k < 2; k++) { const double* s = st + k * OF; const bool see = on && s[7]; show(d[k], see); if (!see) continue;
      float q[3]; put(q, s, 3); if (differ(q, at[k], 3)) { memcpy(at[k], q, 12); const float m[16] = {1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, q[0], q[1], q[2], 1}; place(d[k], m); }
      const int r = (int)st[OF * 2] * 2 + (k == near); if (r != rk[k]) rank(d[k], SEE_THROUGH, rk[k] = r);
      float* o = L[k]->own; put(o, s + 3, 4); put(o + 4, s + 8, 9); put(o + 13, a.skySun, 3); put(o + 16, a.base, 1); put(o + 17, a.falloff, 1); put(o + 18, a.dens, 1); put(o + 19, a.fogEnd, 1); put(o + 20, a.fogSunDir, 3); put(o + 23, a.glow, 3); put(o + 26, a.ext, 3); put(o + 29, a.skyMix, 1); send(L[k]); }
    end();
  }
};

// ---- the rain (lines a pixel wide) and the snow (points): drops in a box round the camera, 120 x 80 x 120 m, moved by their fall, the wind and the camera's own way.
// st: seen; the World has stepped since; how far they have moved (m, all alike), a line's far end from its near one; the colour and how solid; how many of them; the
// seconds and the World's clock (a flake's own sway); a flake's size, half the picture's height
struct Drops : Aloft {
  enum { DROPS = 5000 }; enum { SEEN, STEPPED, MOVE, TAIL = MOVE + 3, COL = TAIL + 3, MANY = COL + 4, DT, CLOCK, SIZE, HALF };
  bool snow; u32 glow, mi, m, d; Look* L; i32 have; float at[DROPS][3];
  void scatter(u32 seed) { game::Rnd r{seed}; for (auto& p : at) { p[0] = (float)((r() - 0.5) * 120); p[1] = (float)((r() - 0.5) * 80); p[2] = (float)((r() - 0.5) * 120); } }
  void make() {
    mi = Kit::mi(snow ? mat::precip_low_snow : mat::precip_low_rain); put(mi, par::precip_low::exposure, 1); only(mi, 2)[2] = (u32)!snow << 8; tex(mi, par::precip_low::map, snow ? glow : texel(255), snow ? MIPS : LINEAR);
    static const Ent E[] = {{par::precip_low::color, 4, 4, ~0}, HAZE_OF(precip_low), {par::precip_low::pointSize, 2, 2, ~4}}; L = look(mi, E, snow ? 14 : 13, 6); made = true;
  }
  void frame(bool on) {
    begin(); on = on && st[SEEN]; const int k = (int)st[MANY], each = snow ? 1 : 2;
    if (on && k > 0) {
      const bool first = !made; if (first) make(); const bool other = k != have;
      if (st[STEPPED] || other) {
        const double *mv = st + MOVE, *t = st + TAIL, *e = A->in.eye, dt = st[DT], clock = st[CLOCK]; static const double HALF_OF[3] = {60, 40, 60}; float* P = anew<float>(k * each * 3), *w = P;
        for (int i = 0; i < DROPS; i++) { float* p = at[i]; const bool drawn = i < k; const double sx = snow ? fsin(clock + i) * 0.8 * dt : 0, sz = snow ? fcos(clock * 0.7 + i) * 0.8 * dt : 0; p[0] = (float)(p[0] + mv[0] + sx); p[1] = (float)(p[1] + mv[1]); p[2] = (float)(p[2] + mv[2] + sz);
          for (int a = 0; a < 3; a++) { const double h = HALF_OF[a]; if (p[a] < -h) p[a] = (float)(p[a] + h * 2); else if (p[a] > h) p[a] = (float)(p[a] - h * 2); if (!drawn) continue; const double q = e[a] + p[a]; w[a] = (float)q; if (!snow) w[3 + a] = (float)(q - t[a]); } if (drawn) w += each * 3; } // (all of them move: it may rain harder)
        if (other) { // (a mesh of so many: how hard it rains changes with the weather, not in a frame)
          let(); u16* I = anew<u16>(k * each); for (int i = 0; i < k * each; i++) I[i] = (u16)i; const Buf B[1] = {{P, (u32)(k * each * 12)}}; m = Kit::mesh(k * each, AT3, 1, B, 1, I, k * each, {{0, 0, 0}, {1, 1, 1}}, 2, snow ? POINTS : LINES); How h; h.cull = false; d = draw(m, mi, h); rank(d, SEE_THROUGH, snow); have = k;
        } else again(m, 0, P, (u32)(k * each * 12));
      }
      float* o = L->own; put(o, st + COL, 4); if (snow) put(o + 4, st + SIZE, 2); send(L);
    }
    if (d) show(d, on && k > 0); end();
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

// ---- what the page calls (src/skyK.js). Any of them: where its st is; freed, once the pen has dropped what it drew
EX(aloftSt) double* aloftSt(Aloft* a) { return a->st; }
EX(aloftFree) void aloftFree(Aloft* a) { for (int k = 0; k < a->looks.n; k++) hfree(a->looks.p[k]); hfree(a->looks.p); a->free(); hfree(a); }
EX(tableNew) SkyTable* tableNew() { SkyTable* t = (SkyTable*)halloc(sizeof(SkyTable)); memset((void*)t, 0, sizeof *t); return t; }
EX(tableFree) void tableFree(SkyTable* t) { t->free(); hfree(t); }
EX(tableRoom) double* tableRoom() { areset(); return anew<double>(LUT_W * 4); } // (for the numbers of tableFrame, or two rows)
EX(tableFrame) int tableFrame(SkyTable* t, Air* A, const double* a) { double q[8], km; memcpy(q, a, sizeof q); t->begin(); if (q[0] != t->gen) t->give(A); const int did = t->frame(q, km); t->end(); O[0] = km; return did; } // (O: what the page reads: from how high)
EX(tableTarget) u32 tableTarget(SkyTable* t, int k) { return t->has[TARGET].p[k]; }
EX(tableRows) int tableRows(SkyTable* t, Air* A, const float* hz, double sa) { return t->rows(A, hz, hz + LUT_W * 4, sa, O); }
EX(tableDown) void tableDown(Air* A, const float* row, double km, double sa) { SkyTable::down(A, row, km, sa); }
EX(domeNew) Dome* domeNew(Air* A, SkyTable* T) { Dome* d = aloft<Dome>(A); d->T = T; return d; }
EX(domePic) void domePic(Dome* d, int k, u32 tex, u32 how) { d->pic[k] = tex; d->how[k] = how; d->fresh |= 1 << k; }
EX(domeFrame) void domeFrame(Dome* d, int on) { d->frame(on); }
EX(cloudSeaNew) CloudSea* cloudSeaNew(Air* A, SkyTable* T, u32 noise, u32 how) { CloudSea* s = aloft<CloudSea>(A); s->T = T; s->noise = noise; s->how = how; return s; }
EX(cloudSeaFrame) void cloudSeaFrame(CloudSea* s, int on) { s->frame(on); }
EX(cloudsNew) CloudField* cloudsNew(int cap) { CloudField* f = (CloudField*)halloc(sizeof(CloudField)); memset((void*)f, 0, sizeof *f); f->cap = cap; f->p = (CloudField::Puff*)halloc(cap * sizeof(CloudField::Puff)); f->order = (i32*)halloc(cap * 4); return f; }
EX(cloudsFree) void cloudsFree(CloudField* f) { hfree(f->p); hfree(f->order); hfree(f->c.p); hfree(f); }
EX(cloudsLay) int cloudsLay(CloudField* f, u32 seed, double clouds, int storm, int cover, double base, double detail) { f->layout(seed, clouds, storm, cover, base, detail); return f->c.n; }
EX(cloudsAt) double* cloudsAt(CloudField* f) { return (double*)f->c.p; } // (8 numbers a cloud: x y z r, r upwards, base, top, its puffs)
EX(cloudsCount) int cloudsCount(CloudField* f) { return f->n; }
EX(cloudsLight) void cloudsLight(CloudField* f, double x, double y, double z) { f->light(x, y, z); }
EX(cloudsWrap) void cloudsWrap(CloudField* f, double x, double z) { f->wrap(x, z); }
EX(cloudsIn) double cloudsIn(CloudField* f, double x, double y, double z) { return f->in(x, y, z); }
EX(cumulusNew) Cumulus* cumulusNew(Air* A, CloudField* F, u32 atlas) { Cumulus* p = aloft<Cumulus>(A); p->F = F; p->atlas = atlas; return p; }
EX(cumulusFrame) void cumulusFrame(Cumulus* p, int on) { p->frame(on); }
EX(decksNew) Decks* decksNew(Air* A, SkyTable* T, u32 noise, u32 how) { Decks* d = aloft<Decks>(A); d->T = T; d->noise = noise; d->how = how; return d; }
EX(decksFrame) void decksFrame(Decks* d, int on) { d->frame(on); }
EX(dropsNew) Drops* dropsNew(Air* A, int snow, u32 glow, u32 seed) { Drops* d = aloft<Drops>(A); d->snow = snow; d->glow = glow; d->scatter(seed); return d; }
EX(dropsFrame) void dropsFrame(Drops* d, int on) { d->frame(on); }
EX(flareNew) Flare* flareNew(Air* A) { return aloft<Flare>(A); }
EX(flareFrame) void flareFrame(Flare* f, int on) { f->frame(on); }
}

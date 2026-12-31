// The places built into the World set up for drawing (things.h draws them): the stunt parks, the canyon jump and its parachute, the water parks, the launch complex, the marina, New York's helipads, the Statue
// of Liberty and the cable cars' cables, and the ring race. A layer each (setup.h), made in the World's own module from what that has of it: the sites as they were built (sitesBuild.h Site), the parks and the race
// as they are flown (parks.h, missions.h). The parks' and the helipads' shapes are read from the models' file as their layer is made (placeModels.h); the landmarks' come as lists (stood.h Given).
//   LOOKS    what a thing wears: a program, its numbers by day and by night, its picture; glowing things that are only there at night burn (stood.h Burn)
//   far off  a park isn't drawn past `hide`; the statue has three forms, each from so far to so far (the core keeps to that)
//   moves    the parachute, the windsocks and the rings are placed anew each frame, from the struct that says where they are
//   the race circuit  what stands by it (trackside.h), with New York's landmarks
//   vehicles the launch stand and the moored boats wear vehicles' paint: the page's (src/gfx/layers/sites.js)
#pragma once
#include "stood.h"
#include "airpaint.h"
#include "throng.h"
namespace game { namespace sited {
// what goes round of the landmarks: a wheel (its hub, its axle, which way it goes across, its rim) and its cars, a train on its track (run: where it is every `apart` m; clock: how far along it is every `step` s)
struct Turning { i32 item, kind, k; }; struct Wheel { double hub[3], axle[2], along[2], rim; }; struct Rails { Row<float> run, clock; double at[3], apart, step; }; enum : i32 { WHEEL_, CAR_, TRAIN_ };
struct Sited : Stood { double O[3], hide; void* from; sites::Site* slab; u32 made; i32 slabItem; u32 deck, net; Row<double> at; Row<Turning> turning; Wheel wheel; Rails rails; Row<u32> fans, wears; float litWas; i32 shown, reds; };  // (from: the parks, the race or the race circuit's track; slab: as drawn, which time it was built; at: what stands where, for what moves; shown, reds: which of the race circuit's times are on its screen; the first of its start lights' items, -1: none; fans: the drawables of a park's spectators, wears: what each of their figures does)
enum : int { EARTH, PAINT, BOARDS_, LAMPS_, POOL, DECK, STEEL, NET, EDGE, LIGHT, SOCKS, STATUE, FLAME, CABLEWAY, WALLS, SHOWN_, BRIGHT, NEON, L_NIGHT, L_SMALL, NETTING, SCREEN_, START_, CARDS_, RINGS_ };
// rgb: its own colour; glow: the light it gives, k[0] times by day, k[1] by night (a glowing or a clear one: how much of it there is); own: colours a corner of its own
struct Look { i32 skin; u32 rgb; float metal, rough; u32 glow; float k[2], slope, steps; bool own; };
static const Look LOOKS[] = {
  {SK_STD, 0xffffff, 0, 0.97f, 0xffffff, {0, 0.42f}, 0, 0, true}, {SK_GLOWING, 0xffffff, 0.15f, 0.5f, 0xffffff, {0, 0.48f}, 0, 0, true}, {SK_STD, 0xffffff, 0, 0.55f, 0xffffff, {0.25f, 0.9f}, -2, -4, false},
  {SK_GLOWING, 0xfff8e8, 0, 0.3f, 0xfff2d0, {1.1f, 4}, 0, 0, true}, {SK_GLOW, 0, 0, 0, 0, {0, 0.4f}, -4, -8, false},
  {SK_STD, 0xffffff, 0.05f, 0.85f, 0, {0, 0}, 0, 0, false}, {SK_VCOL, 0xffffff, 0.3f, 0.6f, 0, {0, 0}, 0, 0, true}, {SK_MASK, 0x2a2c2e, 0, 0.9f, 0, {0, 0}, 0, 0, false},
  {SK_GLOWING, 0xffffff, 0, 0.3f, 0xffffff, {0.2f, 0.8f}, 0, 0, true}, {SK_GLOW, 1, 0, 0, 0, {0, 0.5f}, -4, -8, false}, {SK_VCOL, 0xffffff, 0, 0.8f, 0, {0, 0}, 0, 0, true},
  {SK_GLOWING, 0xffffff, 0.06f, 0.66f, 0xffffff, {0, 0.9f}, 0, 0, true}, {SK_STRUCT, 0xd8a640, 0.85f, 0.28f, 0xffb040, {0.15f, 3}, 0, 0, false}, {SK_LINE, 0x1a1a1a, 0, 0.8f, 0, {0, 0}, 0, 0, false},
  {SK_BLD, 0xffffff}, {SK_GLOWING, 0xffffff, 0.05f, 0.7f, 0xffffff, {0, 0.22f}, 0, 0, true}, {SK_GLOWING, 0xffffff, 0.1f, 0.6f, 0xffffff, {0, 0.55f}, 0, 0, true}, {SK_GLOWING, 0xffffff, 0, 0.5f, 0xffffff, {0.05f, 2.2f}, 0, 0, true}, {SK_LAMP, 0}, {SK_LAMP, 1},
  {SK_BLEND, 0xffffff, 0.3f, 0.5f, 0, {0, 0}, 0, 0, false}, {SK_STD, 0x101010, 0, 0.35f, 0xffffff, {0.85f, 1.1f}, 0, 0, false}, {SK_GLOWING, 0xffffff, 0, 0.3f, 0xffffff, {0.9f, 1.3f}, 0, 0, true}, {SK_GLOWING, 0xffffff, 0, 0.85f, 0xffffff, {0, 0.45f}, 0, 0, true}, {SK_STRUCT, 0xffb020, 0.2f, 0.4f, 0xff8a00, {0, 0}, 0, 0, false}};
static constexpr float POOLS[2][3] = {{1, 0.92f, 0.75f}, {1, 0.94f, 0.8f}}; // (the floodlights' light on the ground, in a park, on a deck)
static constexpr u32 PASSED[2] = {0x40ff80, 0x20c060}; // (a ring flown through)
static constexpr double PIT = 110; // (m: a paddock's finer things are drawn from no further off)
static constexpr double LAMP_M = 3.2; // (m across: the World's night lights; a deck's small ones a third of it)

// ---- what they wear
static bool night(const Sited& T) { const WeatherNums* w = stood::sky(T); return w && (w->night != 0 || w->dark > 0.55); }
static double floodlit(const Sited& T) { const WeatherNums* w = stood::sky(T); return w ? hi(0, lo(1, (w->lightsK - 0.3) / 0.35)) : 0; } // (in the last of the dusk, with the towers' crowns)
static void row(const Sited& T, int look, float* q) {
  memset(q, 0, WORDS * 4); const Race::Ring* r = 0; if (look > RINGS_) { r = ((const Race*)T.from)->ring + (look - RINGS_ - 1); look = RINGS_; } const Look& L = LOOKS[look]; const Soil& s = *T.of;
  if (L.skin == SK_BLD) { stood::walls(T, 1, stood::tier(T), q); return; } const bool dark = night(T); const double lit = look <= PAINT || look == STATUE || look == FLAME || (look >= SHOWN_ && look <= NEON) || look == CARDS_ ? L.k[0] + (L.k[1] - L.k[0]) * floodlit(T) : r ? r->glow : L.k[dark];
  if (L.skin == SK_LAMP) { const WeatherNums* w = stood::sky(T); q[0] = (float)(LAMP_M * T.S->out.pts / (L.rgb ? 3 : 1)); q[1] = 1; q[2] = w ? (float)w->lights : 0; q[4] = (float)(s.high / 2); q[5] = (float)s.ratio; q[8] = q[9] = q[10] = 3; stood::picture(q, 0, T.S->pic(pic::glow), T.S->read(pic::glow)); return; }
  if (L.skin == SK_GLOW) { q[2] = (float)lit; q[3] = 1; memcpy(q + 4, POOLS[L.rgb], 12); q[STATE + 3] = L.slope; q[STATE + 4] = L.steps; stood::picture(q, 0, T.S->pic(pic::glow), T.S->read(pic::glow)); return; }
  if (L.skin == SK_LINE) { q[0] = q[1] = q[2] = 1; q[3] = L.rough; stood::rgb(q + 4, L.rgb); q[7] = 1; return; }
  stood::rgb(q, r && r->passed ? PASSED[0] : L.rgb); if (L.glow) { float e[3]; stood::rgb(e, r && r->passed ? PASSED[1] : L.glow); for (int c = 0; c < 3; c++) q[4 + c] = (float)(e[c] * lit); }
  if (L.skin != SK_STD && L.skin != SK_MASK && L.skin != SK_BLEND) { q[3] = L.metal; q[7] = L.rough; return; }
  q[3] = 1; q[8] = L.rough; q[9] = L.metal; q[12] = q[13] = 1; q[16] = look == BOARDS_ || look == SCREEN_ ? 1.f : look == EARTH ? 2.f : 0.f; q[20] = q[21] = q[24] = q[25] = 1; q[26] = L.own;  float* z = q + STATE; z[1] = z[2] = 1; z[3] = L.slope; z[4] = L.steps; z[5] = look == NET ? 0.5f : 0; if (look == NETTING) { z[0] = 2; z[1] = 0; }
  const u32 how = MIPS | aniso(lo(3, T.S->sharp())); if (look == DECK) stood::picture(q, 0, T.deck, how); else if (look == NET || look == NETTING) stood::picture(q, 0, T.net, MIPS | REPEAT | (look == NETTING ? how : 0)); else if (look == SCREEN_) { stood::picture(q, 0, T.deck, how); stood::picture(q, 2, T.deck, how); } else { const int p = look == EARTH ? (int)pic::dirt : T.which; const u32 id = T.S->pic(p), h = T.S->read(p); stood::picture(q, 0, id, h); if (look == BOARDS_) stood::picture(q, 2, id, h); }
}
static int wear(Sited& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(LOOKS[look > RINGS_ ? (int)RINGS_ : look].skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }

// ---- a helipad's pictures, painted as a canvas would (airpaint.h)
// its deck: a dark non-slip surface, the landing area's edge, the yellow touchdown circle, the H, the weight it bears (drawn for a 24 m deck: the marks scale with smaller ones)
static void deckPicture(u8* o) {
  using namespace airpaint; constexpr int S = 1024; constexpr double M = S / 24.0, C = S / 2; const airpaint::Pic P{o, S, S}; flat(P, 0x44484c); Rnd r{4711}; for (int k = 0; k < 9000; k++) { const double v = 56 + r() * 30, x = r() * S, y = r() * S, w = 2 + r() * 3, h = 2 + r() * 3; rect(P, x, y, w, h, {v, v + 3, v + 6}, 0.5); }
  const Rgb line = rgb(0xf2f2ee), yellow = rgb(0xf5c518), white = rgb(0xf7f7f2); airpaint::frame(P, 0.5 * M, 0.5 * M, S - M, S - M, 0.35 * M, line);
  { const double a = 6.1 * M, b = 7.1 * M; for (int y = (int)(C - b) - 1; y < C + b + 1; y++) for (int x = (int)(C - b) - 1; x < C + b + 1; x++) { const double d = hyp2(x + 0.5 - C, y + 0.5 - C); P.put(x, y, yellow, hi(0, lo(1, lo(d - a, b - d) + 0.5))); } }
  const double hw = 1.9 * M, hh = 2.6 * M, b = 0.75 * M; rect(P, C - hw, C - hh, b, 2 * hh, white); rect(P, C + hw - b, C - hh, b, 2 * hh, white); rect(P, C - hw, C - b / 2, 2 * hw, b, white);
  airpaint::frame(P, C - 1.6 * M, S - 3.4 * M, 3.2 * M, 1.9 * M, 0.25 * M, white); Brush K(P); const double size = 1.4 * M; K.spell("6.0", C - Brush::across("6.0", size) / 2, S - 2.42 * M + letters::SANS_CAP * size / (double)letters::EM / 2, size); K.full(white);
}
// its safety net: a coarse rope mesh, clear between the ropes
static void netPicture(u8* o) { for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) { const auto on = [](int v) { const double d = lo(ab(v + 0.5 - 32), lo(v + 0.5, 63.5 - v)); return hi(0, lo(1, 3 - d)); }; const double a = on(x), b = on(y); u8* p = o + (y * 64 + x) * 4; p[0] = p[1] = p[2] = 255; p[3] = (u8)((a + b - a * b) * 255 + 0.5); } }
static u32 painted(Sited& T, int s, void (*f)(u8*), int format) { u8* o = anew<u8>(s * s * 4); f(o); const u32 id = T.texture(s, s, format, Kit::levels(s)); T.texels(id, s, s, o, (u32)(s * s * 4)); Kit::mips(id); return id; }

// ---- shapes
static const float* floats(double p) { return (const float*)(uptr)p; }
// the box in the world of what stands at m, half a metre wider
static void about(const float* pos, int n, const float* m, float* o) {
  double b[6] = {INF, INF, INF, -INF, -INF, -INF}, w[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], pos[i]); b[e + 3] = hi(b[e + 3], pos[i]); }
  for (int c = 0; c < 8; c++) { const double x = b[c & 1 ? 3 : 0], y = b[c & 2 ? 4 : 1], z = b[c & 4 ? 5 : 2]; for (int e = 0; e < 3; e++) { const double v = m[e] * x + m[4 + e] * y + m[8 + e] * z + m[12 + e]; w[e] = lo(w[e], v); w[e + 3] = hi(w[e + 3], v); } } for (int e = 0; e < 6; e++) o[e] = (float)(w[e] + (e < 3 ? -0.5 : 0.5));
}
static Box boxed(const float* p, int n) { double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], p[i]); b[e + 3] = hi(b[e + 3], p[i]); } Box B; for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2 + 1e-3); } return B; }
// a mesh where it stands, in whichever way its look is drawn; stays: kept to its box in the world (what moves has only its own)
static int stand(Sited& T, int look, const Lists& s, const float* m, bool stays = true) {
  const Look& L = LOOKS[look > RINGS_ ? (int)RINGS_ : look]; const int skin = wear(T, look); int i;
  if (L.skin == SK_STD || L.skin == SK_MASK || L.skin == SK_BLEND) { Lists q = s; q.box = boxed(s.pos, s.n); if (!L.own) q.col = 0; i = T.single(skin, q, m, false); }
  else if (L.skin == SK_GLOW) { float* c = anew<float>(s.n * 3); for (int k = 0; k < s.n * 3; k++) c[k] = 1; Lists q = s; q.nor = c; i = T.built(skin, q, s.uv, 1, 4, m, {(double)build::THROUGH, 4, 0, -1}); T.burning.push({i, skin}); }
  else { float* c = 0; if (L.own) { c = anew<float>(s.n * 4); for (int k = 0; k < s.n; k++) { memcpy(c + k * 4, s.col + k * 3, 12); c[k * 4 + 3] = L.metal; } } i = T.built(skin, s, c, c ? 2 : 0, 4, m, {-1, -1, 0, -1}); }
  if (stays) { float b[6]; about(s.pos, s.n, m, b); T.band(i, b, 0, 0); } return i;
}
static Lists listsOf(const Given& g) { return {(i32)g.corners, floats(g.pos), floats(g.nor), floats(g.uv), floats(g.col), (const void*)(uptr)g.ix, (i32)g.indices, g.wide != 0 ? 4 : 2, {}}; }
// a stored one's (placeModels.h), unpacked into the arena: by its number among the file's shapes; or as { pos, nor, uv, col }, its corners in order
static Lists shapeNo(models::Text t) {
  Lists o = {}; const int k = (int)models::num(t, -1.); if (k < 0 || k >= models::STORE->geos.n) return o; const models::Text g = models::STORE->geos.p[k], ix = models::in(g, "i"); int n;
  models::list(models::in(g, "a"), [&](int, models::Text a) { models::Text v[3] = {}; models::list(a, [&](int i, models::Text x) { if (i < 3) v[i] = x; }); ::Json J(v[0].p, v[0].n); const ::Json::Str s = J.str(); const float* p = models::take<float>(v[2], n); if (s.is("position")) { o.pos = p; o.n = n / 3; } else if (s.is("normal")) o.nor = p; else if (s.is("uv")) o.uv = p; else if (s.is("color")) o.col = p; });
  o.wide = models::wide(ix); if (o.wide == 4) o.ix = models::take<u32>(ix, n); else o.ix = models::take<u16>(ix, n); o.ni = n; return o;
}
static Lists shapeBy(models::Text t) { Lists o = {}; int n; o.nor = models::take<float>(models::in(t, "nor"), n); o.uv = models::take<float>(models::in(t, "uv"), n); o.col = models::take<float>(models::in(t, "col"), n); o.pos = models::take<float>(models::in(t, "pos"), n); o.n = n / 3; return o; }
static const float* floatsIn(models::Text t, int& n) { Vec<double> v = {}; n = models::nums(t, v); float* o = anew<float>(n + 1); for (int k = 0; k < n; k++) o[k] = (float)v.p[k]; return o; }
static void lamps(Sited& T, int look, int n, const float* pos, const float* col) { if (!n) return; const int s = wear(T, look), i = T.points(s, n, pos, col, 0, 0, UNIT); T.burning.push({i, s}); float b[6]; about(pos, n, UNIT, b); T.band(i, b, 0, 0); }
static int walls(Sited& T, const sites::Site& S) {
  const auto& M = S.SM; const int n = (int)M.n, ni = (int)M.ni, wide = n > 65535 ? 4 : 2; const void* ix = M.idx; if (wide == 2) { u16* o = anew<u16>(ni + 1); for (int i = 0; i < ni; i++) o[i] = (u16)M.idx[i]; ix = o; }
  const int k = T.building(wear(T, WALLS), {n, M.pos, 0, M.uv, 0, ix, ni, wide, boxed(M.pos, n)}, M.nor, M.col, M.atl, azero<u8>(n + 1), UNIT); T.items.p[k].own = 1; float b[6]; about(M.pos, n, UNIT, b); T.band(k, b, 0, 0); return k;
}
// turned about y and standing at x, y, z (as three.js makes a matrix of a turn)
static void posed(float* m, double x, double y, double z, double yaw) { const double q = fsin(yaw / 2), w = fcos(yaw / 2), q2 = q + q, c = 1 - q * q2, s = w * q2; memcpy(m, UNIT, 64); m[0] = m[10] = (float)c; m[2] = (float)-s; m[8] = (float)s; m[12] = (float)x; m[13] = (float)y; m[14] = (float)z; }
// at p, its z towards `to`, k times as big
static void facing(float* m, V3 p, V3 to, double k) {
  V3 z = to - p; double l = hyp3(z.x, z.y, z.z); if (l == 0) z = {0, 0, 1}; else z = {z.x / l, z.y / l, z.z / l}; V3 x = cross({0, 1, 0}, z); l = hyp3(x.x, x.y, x.z); if (l == 0) { z.z += 0.0001; z = unit(z); x = cross({0, 1, 0}, z); l = hyp3(x.x, x.y, x.z); } x = {x.x / l, x.y / l, x.z / l}; const V3 y = cross(z, x), A[3] = {x, y, z};
  memcpy(m, UNIT, 64); for (int c = 0; c < 3; c++) { m[c * 4] = (float)(A[c].x * k); m[c * 4 + 1] = (float)(A[c].y * k); m[c * 4 + 2] = (float)(A[c].z * k); } m[12] = (float)p.x; m[13] = (float)p.y; m[14] = (float)p.z;
}

// ---- the layers. a: as setup.h layerNew lists it
// A park's spectators (tools/people/fans.mjs the figures and their one movement, tools/models/parks/kit.mjs seated who sits where): a block of a stand is a drawable a figure, each from so far to so far off its box, by
// the picture's quality. Their row is the city's people's (throng.h; gfx/materials/crowd_low.mat): somebody walking nowhere, whose walk is that movement. So nothing is done for them in a frame.
static constexpr float FANS_NEAR[4] = {0, 14, 32, 55}, FANS_FAR[4] = {38, 60, 110, 170}; // (m: within the first the finest figure, from the second on the plainest)
struct Figures { u32 ms[3], tx[3]; int frames; bool on; };
static void figures(Sited& T, Figures& G, bool fine) {
  using models::in; using models::num; using models::take; memset(&G, 0, sizeof G); if (!models::here()) return; const models::Text F = models::STORE->fans; const int frames = G.frames = (int)num(F, "frames"); if (!frames) return; u32 *ms = G.ms, *tx = G.tx;
  models::list(in(F, "levels"), [&](int l, models::Text L) {
    if (l > 2 || (!l && !fine)) return; const int nv = (int)num(L, "verts"); int ni, nm, np, nn; const u16* ix = take<u16>(in(L, "index"), ni); const u8* M = take<u8>(in(L, "mat"), nm); const i16* P = (const i16*)take<u16>(in(L, "pos"), np); const i8* N = take<i8>(in(L, "nor"), nn); if (!ix || nm != nv || np != nv * frames * 3 || nn != np) return;
    float *V = anew<float>(nv * 3), *W = anew<float>(nv), *X = anew<float>(nv * frames * 8); for (int i = 0; i < nv; i++) { for (int e = 0; e < 3; e++) V[i * 3 + e] = P[(i * 3 + e) * frames] / 16384.f; W[i] = M[i]; } for (int f = 0; f < frames; f++) for (int i = 0; i < nv; i++) { float* x = X + (f * nv + i) * 8; x[3] = x[7] = 0; for (int e = 0; e < 3; e++) { const int q = (i * 3 + e) * frames + f; x[e] = P[q] / 16384.f; x[4 + e] = N[q] / 127.f; } }
    static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32, 0, 0, 4}}; const Buf B[2] = {{V, (u32)nv * 12}, {W, (u32)nv * 4}}; ms[l] = T.mesh(nv, A, 2, B, 2, ix, ni, {{0, 0.5f, 0}, {1, 1, 1}});
    tx[l] = T.texture(nv * 2, frames, RGBA32F); T.texels(tx[l], nv * 2, frames, X, (u32)(nv * frames) * 32);
  });
  G.on = ms[1] && ms[2];
}
// k of them, a row each (R), in the box b: the finest figure to `fine` m off it, the next to `plain`, the last to `far` (0: however far)
static void seated(Sited& T, const Figures& G, const float* R, int k, const float* b, float fine, float plain, float far) {
  for (int l = 0; l < 3; l++) { if (!G.ms[l]) continue; const u32 i = T.mi(mat::crowd_low); Kit::tex(i, cl::vat, G.tx[l], NEAREST); Kit::put(i, cl::vatK, 1, (float)G.frames, 0, 0); Kit::put(i, cl::reach, 1e6f); Kit::put(i, cl::lit, 0); T.wears.push(i); /* (its own: it has the block's rows) */ Kit::How h; h.cast = l < 2; Many m = {}; m.d = T.draw(G.ms[l], i, h); m.fill(T, R, k, 0, 0, boxOf(b), 4, cl::sgInstances); Kit::band(m.d, b, l == 2 ? far : l ? plain : fine, l == 2 ? plain : l ? fine : 0); T.fans.push(m.d); }
}
static void fans(Sited& T, const sites::Park& P0, const float* at, int n) {
  using models::in; using models::num; const int tier = stood::tier(T); if (!n) return; const float NEAR = FANS_NEAR[tier], FAR = FANS_FAR[tier]; Figures G; figures(T, G, NEAR > 0); if (!G.on) return;
  int from = 0; T.litWas = 0; models::list(in(P0.model, "blocks"), [&](int, models::Text t) {
    const int k = (int)num(t, 0.); if (k <= 0 || from + k > n) return; float *R = anew<float>(k * 16), b[6] = {1e30f, 1e30f, 1e30f, -1e30f, -1e30f, -1e30f};
    for (int i = 0; i < k; i++) { const float* s = at + (from + i) * 11; float* r = R + i * 16; const V3 p = P0.at({s[0], s[1], s[2]}); const double yaw = s[3] + P0.yaw, sp = s[4] / 16. * s[6];
      const float q[16] = {(float)p.x, (float)p.y, (float)p.z, 1e6f, (float)(fsin(yaw) * 1e-6), (float)(fcos(yaw) * 1e-6), 0, (float)sp, s[5], 0, s[4], 0, s[7], s[8], s[9], s[10]}; memcpy(r, q, 64); for (int e = 0; e < 3; e++) { b[e] = (float)lo(b[e], q[e] - (e == 1 ? 0.2 : 0.8)); b[e + 3] = (float)hi(b[e + 3], q[e] + (e == 1 ? 2.4 : 0.8)); } }
    from += k; seated(T, G, R, k, b, NEAR, FAR, 0);
  });
}
// a park: its earth (with the lot it lies on, where the page's ground was levelled for one), paint, boards, lamps, pools of light
static void park(Sited& T, const sites::Park& P0) {
  static const char* const NAMES[5] = {"earth", "paint", "sign", "lamp", "pool"}; const models::Text mesh = models::in(P0.model, "mesh"); float m[16]; T.O[0] = P0.O.x; T.O[1] = P0.O.y; T.O[2] = P0.O.z; T.hide = P0.hide; posed(m, P0.O.x, P0.O.y, P0.O.z, P0.yaw); const sites::Site* lot = P0.lot;
  for (int k = EARTH; k <= POOL; k++) {
    Lists s = shapeNo(models::in(mesh, NAMES[k])); const int l = k == EARTH && lot ? lot->lotP.n / 3 : 0; if (!s.n && !l) continue; if (!l) { stand(T, k, s, m); continue; }
    const int n = l + s.n, li = lot->lotI.n, ni = li + s.ni; float *P = anew<float>(n * 3), *N = azero<float>(n * 3), *U = anew<float>(n * 2), *C = anew<float>(n * 3); u32* I = anew<u32>(ni + 1); for (int i = 0; i < l; i++) N[i * 3 + 1] = 1; memcpy(P, lot->lotP.p, l * 12); memcpy(C, lot->lotC.p, l * 12); memcpy(U, lot->lotU.p, l * 8); memcpy(I, lot->lotI.p, li * 4);
    if (s.n) { memcpy(P + l * 3, s.pos, s.n * 12); memcpy(N + l * 3, s.nor, s.n * 12); memcpy(U + l * 2, s.uv, s.n * 8); memcpy(C + l * 3, s.col, s.n * 12); } for (int i = 0; i < s.ni; i++) I[li + i] = (s.wide == 4 ? ((const u32*)s.ix)[i] : ((const u16*)s.ix)[i]) + (u32)l;
    const int wide = n > 65535 ? 4 : 2; if (wide == 2) for (int i = 0; i < ni; i++) ((u16*)I)[i] = (u16)I[i]; stand(T, k, {n, P, N, U, C, I, ni, wide, {}}, m);
  }
  // the paddock's finer things from close by, and what stands for them from further off
  for (int k = 0; k < 2; k++) { const Lists s = shapeNo(models::in(mesh, k ? "far" : "near")); if (!s.n) continue; const int i = stand(T, PAINT, s, m); float b[6]; about(s.pos, s.n, m, b); T.band(i, b, k ? PIT : 0, k ? 0 : PIT); }
  int n; const float* at = models::take<float>(models::in(P0.model, "arrays", "fans"), n); fans(T, P0, at, at ? n / 11 : 0);
}
// every pad's things of a kind end to end, each stood on its roof. of(k): the k-th's
template <class F> static Lists roofed(const sites::Decks& D, F of) {
  int nv = 0; Lists* L = anew<Lists>(D.n + 1); for (int k = 0; k < D.n; k++) { L[k] = of(D.d[k]); nv += L[k].n; } Lists o = {nv, anew<float>(nv * 3 + 1), azero<float>(nv * 3 + 1), azero<float>(nv * 2 + 1), anew<float>(nv * 3 + 1), 0, 0, 0, {}}; int v = 0; o.ix = Things::corners(nv, o.wide); o.ni = nv;
  for (int k = 0; k < D.n; k++) { const Lists& s = L[k]; const sites::Deck& r = D.d[k]; for (int i = 0; i < s.n * 3; i += 3) for (int e = 0; e < (s.nor ? 2 : 1); e++) { const float* p = (e ? s.nor : s.pos) + i; float* q = (float*)(e ? o.nor : o.pos) + v * 3 + i; const double u = p[0], w = p[2]; q[0] = (float)(r.ux * u - r.uz * w + (e ? 0 : r.x)); q[1] = (float)(p[1] + (e ? 0 : r.roof)); q[2] = (float)(r.uz * u + r.ux * w + (e ? 0 : r.z)); }
    memcpy((float*)o.col + v * 3, s.col, s.n * 12); if (s.uv) memcpy((float*)o.uv + v * 2, s.uv, s.n * 8); v += s.n; } return o;
}
static void helipads(Sited& T, const sites::Decks& D) {
  using models::in; static const int KIND[5] = {DECK, STEEL, NET, EDGE, LIGHT}; static const char *const NAMES[5] = {"deck", "paint", "net", "lamp", "pool"}, *const LIT[2] = {"lamps", "small"}; T.deck = painted(T, 1024, deckPicture, SRGBA8); T.net = painted(T, 64, netPicture, RGBA8);
  for (int k = 0; k < 5; k++) stand(T, KIND[k], roofed(D, [&](const sites::Deck& q) { return shapeBy(in(in(q.model, "shapes"), NAMES[k])); }), UNIT, false);
  for (int k = 0; k < 2; k++) { const Lists s = roofed(D, [&](const sites::Deck& q) { const models::Text l = in(q.model, LIT[k]); Lists o = {}; int n; o.col = floatsIn(in(l, "c"), n); o.pos = floatsIn(in(l, "p"), n); o.n = n / 3; return o; }); lamps(T, L_NIGHT + k, s.n, s.pos, s.col); }
  const Lists sock = shapeBy(in(models::STORE->helipads, "sock")); int first = -1; for (int k = 0; k < D.n; k++) { for (const double v : D.d[k].sock) T.at.push(v); if (first < 0) first = stand(T, SOCKS, sock, UNIT, false); else { const u32 m = T.items.p[first].mesh; T.add(ONE, m, T.draw(m, T.wearing(wear(T, SOCKS)), T.how(wear(T, SOCKS), UNIT)), UNIT); } } T.rows = first;
}
static void marked(Sited& T, const double* at); namespace trackside { static void make(Sited& T, const ::Track& track); static void frame(Sited& T, float* F); }
// the statue's forms, each from its distance to the next one's, off the nearest's box; its flame; the cables
static void landmarks(Sited& T, const double* a) {
  const int n = (int)a[1]; const Given* G = (const Given*)(uptr)a[2]; const float* M = floats(a[3]); const double* D = (const double*)(uptr)a[4]; float b[6];
  for (int k = 0; k < n; k++) { const Lists s = listsOf(G[k]); if (!k) { about(s.pos, s.n, M, b); for (int e = 0; e < 6; e++) b[e] += e < 3 ? 0.5f : -0.5f; } const int i = stand(T, STATUE, s, M + k * 16, n < 2); if (n > 1) T.band(i, b, k ? D[k] : 0, k + 1 < n ? D[k + 1] : 0); }
  if (a[5]) stand(T, FLAME, listsOf(G[n]), M + n * 16); if (a[6]) { const float* P = floats(a[7]); const int c = (int)a[6]; const int i = T.built(wear(T, CABLEWAY), {c, P, 0, 0, 0, 0, 0, 2, {}}, 0, 0, 1, UNIT, {(double)build::THROUGH, 0, 2, -1}); float w[6]; about(P, c, UNIT, w); for (int e = 0; e < 6; e++) w[e] += e < 3 ? -1.5f : 1.5f; T.band(i, w, 0, 0); }
  const double* K = (const double*)(uptr)a[9]; for (int k = 0; k < (int)a[8]; k++) marked(T, K + k * 4); if (a[10]) trackside::make(T, *(const ::Track*)(uptr)a[10]); models::rest();
}
// a landmark's part (tools/models/landmarks/kit.mjs) as a mesh: its rods, a prism each (of three sides, lit as if round, or of four where it's a third of a metre thick), then its flat pieces
static Lists part(models::Text t) {
  using models::in; using models::take; int nr, np, nf; const float* R = take<float>(in(t, "rods"), nr); const u8* K = take<u8>(in(t, "paint"), np); const models::Text mesh = in(t, "mesh"); const Lists f = mesh.n ? shapeBy(mesh) : Lists{}; nf = f.n; Vec<double> paints = {}; models::nums(in(t, "paints"), paints);
  int nv = nf, ni = nf; const auto thick = [&](int k) { return hi(R[k * 8 + 6], R[k * 8 + 7]) >= 0.34; }; for (int k = 0; k < np; k++) { nv += thick(k) ? 16 : 6; ni += thick(k) ? 24 : 18; }
  float *P = anew<float>(nv * 3 + 1), *N = anew<float>(nv * 3 + 1), *C = anew<float>(nv * 3 + 1); u32* I = anew<u32>(ni + 1); if (nf) { memcpy(P, f.pos, nf * 12); memcpy(N, f.nor, nf * 12); memcpy(C, f.col, nf * 12); } for (int i = 0; i < nf; i++) I[i] = (u32)i; int v = nf, c = nf;
  for (int k = 0; k < np; k++) {
    const float* r = R + k * 8; const V3 a = {r[0], r[1], r[2]}, b = {r[3], r[4], r[5]}, d = unit(b - a), s = unit(cross(d, ab(d.y) < 0.95 ? V3{0, 1, 0} : V3{1, 0, 0})), u = cross(s, d); float rgb[3]; stood::rgb(rgb, (u32)paints.p[K[k]]); const double w = r[6] / 2, h = r[7] / 2;
    const auto put = [&](V3 p, V3 n) { P[v * 3] = (float)p.x; P[v * 3 + 1] = (float)p.y; P[v * 3 + 2] = (float)p.z; N[v * 3] = (float)n.x; N[v * 3 + 1] = (float)n.y; N[v * 3 + 2] = (float)n.z; memcpy(C + v * 3, rgb, 12); v++; };
    if (thick(k)) { const V3 E[4] = {s * w + u * h, s * -w + u * h, s * -w + u * -h, s * w + u * -h}, F[4] = {u, s * -1, u * -1, s}; for (int e = 0; e < 4; e++) { const u32 o = (u32)v; put(a + E[e], F[e]); put(a + E[(e + 1) & 3], F[e]); put(b + E[(e + 1) & 3], F[e]); put(b + E[e], F[e]); static const u8 Q[6] = {0, 2, 1, 0, 3, 2}; for (const int q : Q) I[c++] = o + q; } }
    else { const u32 o = (u32)v; for (int e = 0; e < 3; e++) { const double t = e * PI * 2 / 3 + 0.5; const V3 n = s * fcos(t) + u * fsin(t), q = s * (fcos(t) * w * 1.15) + u * (fsin(t) * h * 1.15); put(a + q, n); put(b + q, n); } for (u32 e = 0; e < 3; e++) { const u32 A = o + e * 2, B = o + (e + 1) % 3 * 2; const u32 Q[6] = {A, B + 1, B, A, A + 1, B + 1}; for (const u32 q : Q) I[c++] = q; } }
  }
  const int wide = nv > 65535 ? 4 : 2; if (wide == 2) for (int i = 0; i < ni; i++) ((u16*)I)[i] = (u16)I[i]; return {nv, P, N, 0, C, I, ni, wide, {}};
}
static void kept(models::Text t, Row<float>& o) { int n; const float* p = models::take<float>(t, n); for (int k = 0; k < n; k++) o.push(p[k]); }
// a landmark that is a model of its own: each part from so near to so far off its box; those that move, their box the whole they move in
static void marked(Sited& T, const double* at) {
  using models::in; using models::num; const char* name = (const char*)(uptr)at[3]; const models::Text m = in(models::STORE->landmarks, name); float M[16]; posed(M, at[0], at[1], at[2], 0); double v[3];
  const auto three = [&](const char* key, double* o, int n) { models::list(in(m, key), [&](int i, models::Text x) { if (i < n) o[i] = num(x, 0.); }); }; float whole[6];
  if (in(m, "hub").n) { Wheel& W = T.wheel; three("hub", v, 3); for (int e = 0; e < 3; e++) W.hub[e] = at[e] + v[e]; three("axle", W.axle, 2); three("along", W.along, 2); W.rim = num(m, "rim"); for (int e = 0; e < 3; e++) { const double r = W.rim + 3; whole[e] = (float)(W.hub[e] - r); whole[e + 3] = (float)(W.hub[e] + r); } }
  if (in(m, "run").n) { Rails& R = T.rails; kept(in(m, "run"), R.run); kept(in(m, "clock"), R.clock); R.apart = num(m, "apart"); R.step = num(m, "step"); memcpy(R.at, at, 24); about(R.run.p, R.run.n / 3, M, whole); }
  int cars = 0; models::list(in(m, "parts"), [&](int, models::Text t) {
    const auto is = [&](const char* key, const char* word) { const models::Text q = in(t, key); if (!q.n) return false; ::Json J(q.p, q.n); return J.str().is(word); }; const int look = is("look", "NEON") ? NEON : is("look", "BRIGHT") ? BRIGHT : SHOWN_; const double near = num(t, "near"), far = num(t, "far"); const Lists s = part(t); if (!s.n) return;
    const auto band = [&](int i, const float* b) { T.band(i, b, near, far); }; if (is("move", "wheel")) { const int i = stand(T, look, s, UNIT, false); band(i, whole); T.turning.push({i, WHEEL_, 0}); return; }
    const int n = is("move", "car") ? 8 : is("move", "train") ? 3 : 0; if (!n) { const int i = stand(T, look, s, M, false); float b[6]; about(s.pos, s.n, M, b); band(i, b); return; }
    int first = -1; for (int k = 0; k < n; k++) { int i; if (first < 0) i = first = stand(T, look, s, UNIT, false); else { const u32 g = T.items.p[first].mesh; const int w = wear(T, look); i = T.add(ONE, g, T.draw(g, T.wearing(w), T.how(w, UNIT)), UNIT); } band(i, whole); T.turning.push({i, n == 8 ? CAR_ : TRAIN_, n == 8 ? cars++ : k}); }
  });
}
// as they are at a time (s): the wheel round once in 70 s; its cars upright, the first eight on the rim, the others where they have rolled to on their rails (tools/models/landmarks/wheel.mjs); the train's cars one after another
static void goRound(Sited& T, double t) {
  const Wheel& W = T.wheel; const double turn = t * (PI * 2 / 70), slot = PI / 8;
  for (int i = 0; i < T.turning.n; i++) { const Turning& g = T.turning.p[i]; float* m = T.items.p[g.item].home;
    if (g.kind == WHEEL_) { const double c = fcos(turn), s = fsin(turn); const V3 A = {W.along[0], 0, W.along[1]}, X = {W.axle[0], 0, W.axle[1]}, a = {A.x * c, s, A.z * c}, u = {-A.x * s, c, -A.z * s}; const auto col = [&](int k, double p, double q, double r) { const V3 v = a * p + u * q + X * r; m[k] = (float)v.x; m[k + 1] = (float)v.y; m[k + 2] = (float)v.z; }; col(0, A.x, 0, X.x); col(4, 0, 1, 0); col(8, A.z, 0, X.z); for (int e = 0; e < 3; e++) m[12 + e] = (float)W.hub[e]; }
    else if (g.kind == CAR_) { double a = turn, r = W.rim; if (g.k < 8) a += g.k * 2 * slot; else { const int k = g.k < 16 ? (g.k - 8) * 2 : (g.k - 16) * 2 + 1; a += (k + 0.5) * slot; const double q = hi(0, lo(1, 0.5 - 1.1 * fsin(a))); a += -0.13 + 0.26 * q * q * (3 - 2 * q); r = 10.6 + 7.4 * q; } posed(m, W.hub[0] + W.along[0] * fcos(a) * r, W.hub[1] + fsin(a) * r, W.hub[2] + W.along[1] * fcos(a) * r, 0); }
    else { const Rails& R = T.rails; const int n = R.run.n / 3, c = R.clock.n; if (n < 4 || c < 2) continue; const double q = t / R.step, w = q - fl(q / (c - 1)) * (c - 1); const int k = (int)w < c - 2 ? (int)w : c - 2; const double s = R.clock.p[k] + (R.clock.p[k + 1] - R.clock.p[k]) * (w - k) - g.k * 3.8; const auto on = [&](double d) { double x = d / R.apart; x -= fl(x / n) * n; const int a = (int)x % n, b = (a + 1) % n; const double f = x - fl(x); const float *p = R.run.p + a * 3, *o = R.run.p + b * 3; return V3{R.at[0] + p[0] + (o[0] - p[0]) * f, R.at[1] + p[1] + (o[1] - p[1]) * f, R.at[2] + p[2] + (o[2] - p[2]) * f}; }; const V3 a = on(s - 1.4), b = on(s + 1.4); facing(m, (a + b) * 0.5, a, 1); }
  }
}
// the race's rings: one shape, a torus, twelve looks (each glows as it is)
static void rings(Sited& T) {
  const Race& R = *(const Race*)T.from; constexpr int J = 12, I = 48; constexpr double TUBE = 1.3; const int n = (J + 1) * (I + 1); float *P = anew<float>(n * 3), *N = anew<float>(n * 3); u16* ix = anew<u16>(J * I * 6); int v = 0, c = 0;
  for (int j = 0; j <= J; j++) for (int i = 0; i <= I; i++, v++) { const double u = (double)i / I * (PI * 2), w = (double)j / J * PI * 2, p[3] = {(R.R + TUBE * fcos(w)) * fcos(u), (R.R + TUBE * fcos(w)) * fsin(u), TUBE * fsin(w)}, d[3] = {p[0] - R.R * fcos(u), p[1] - R.R * fsin(u), p[2]}, l = 1 / hyp3(d[0], d[1], d[2]); for (int e = 0; e < 3; e++) { P[v * 3 + e] = (float)p[e]; N[v * 3 + e] = (float)(d[e] * l); } }
  for (int j = 1; j <= J; j++) for (int i = 1; i <= I; i++) { const int a = (I + 1) * j + i - 1, b = (I + 1) * (j - 1) + i - 1; const int Q[6] = {a, b, a + 1, b, b + 1, a + 1}; for (const int q : Q) ix[c++] = (u16)q; }
  for (int k = 0; k < Race::RINGS; k++) { if (!k) stand(T, RINGS_ + 1, {n, P, N, 0, 0, ix, c, 2, {}}, UNIT, false); else { const u32 m = T.items.p[0].mesh; T.add(ONE, m, T.draw(m, T.wearing(wear(T, RINGS_ + 1 + k)), T.how(k, UNIT)), UNIT); } }
}
// your parachute: nine cells side by side on an arc about where its lines meet (0, 0, 0), each blown up between its ribs, open at the front; lines from every rib to the two shoulders. 7.6 m across, 2.9 m deep
static void parachute(Sited& T) {
  constexpr int CELLS = 9, ACROSS = 4, ALONG = 6; constexpr double LINE = 5.6, HALF = 0.68, DEEP = 2.9, FRONT = -1.15; static constexpr double X[ALONG + 1] = {0, 0.06, 0.16, 0.32, 0.52, 0.76, 1}, THICK[ALONG + 1] = {0.12, 0.27, 0.36, 0.37, 0.28, 0.14, 0.01};
  static const u32 COLOUR[5] = {0xd8281e, 0xf6f6f2, 0x1c5fd0, 0xf6f6f2, 0xffb81c}; const int most = (CELLS * (ACROSS * (ALONG * 2 + 1)) + 2 * ALONG + 66) * 4; float *P = anew<float>(most * 3), *N = anew<float>(most * 3), *C = anew<float>(most * 3); u16* ix = anew<u16>(most / 4 * 6); int v = 0, c = 0;
  const auto quad = [&](V3 a, V3 b, V3 d, V3 e, const float* rgb, double k) { V3 n = cross(b - a, e - a); if (dot(n, n) < 1e-12) n = cross(d - b, a - b); n = unit(n); const V3 Q[4] = {a, b, d, e}; for (const V3& q : Q) { P[v * 3] = (float)q.x; P[v * 3 + 1] = (float)q.y; P[v * 3 + 2] = (float)q.z; N[v * 3] = (float)n.x; N[v * 3 + 1] = (float)n.y; N[v * 3 + 2] = (float)n.z; for (int i = 0; i < 3; i++) C[v * 3 + i] = (float)(rgb[i] * k); v++; } static const u8 TWO[6] = {0, 1, 2, 0, 2, 3}; for (const int i : TWO) ix[c++] = (u16)(v - 4 + i); };
  const auto on = [&](double s, int j, bool top) { const double cell = (s + 1) / 2 * CELLS, u = cell - fl(lo(cell, CELLS - 1e-9)), blown = fsin(PI * lo(1, u)) * 0.13 * (1 - 0.6 * X[j]), a = s * HALF, r = LINE + (top ? THICK[j] + blown : -blown * 0.5); return V3{r * fsin(a), r * fcos(a), FRONT + X[j] * DEEP * (1 - 0.1 * s * s)}; };
  for (int k = 0; k < CELLS; k++) { float rgb[3]; stood::rgb(rgb, COLOUR[k < 5 ? k : 8 - k]); const float dark[3] = {0.012f, 0.012f, 0.016f};
    for (int i = 0; i < ACROSS; i++) { const double s0 = (k + (double)i / ACROSS) / CELLS * 2 - 1, s1 = (k + (i + 1.0) / ACROSS - (i + 1 == ACROSS ? 1e-6 : 0)) / CELLS * 2 - 1; quad(on(s0, 0, false), on(s0, 0, true), on(s1, 0, true), on(s1, 0, false), dark, 1); for (int j = 0; j < ALONG; j++) { quad(on(s0, j, true), on(s0, j + 1, true), on(s1, j + 1, true), on(s1, j, true), rgb, 1); quad(on(s0, j, false), on(s1, j, false), on(s1, j + 1, false), on(s0, j + 1, false), rgb, 0.8); } } }
  { float rgb[3]; stood::rgb(rgb, COLOUR[0]); for (int j = 0; j < ALONG; j++) { quad(on(-1, j, false), on(-1, j + 1, false), on(-1, j + 1, true), on(-1, j, true), rgb, 0.9); quad(on(1 - 1e-9, j, false), on(1 - 1e-9, j, true), on(1 - 1e-9, j + 1, true), on(1 - 1e-9, j + 1, false), rgb, 0.9); } }
  const float cord[3] = {0.55f, 0.55f, 0.52f}, strap[3] = {0.02f, 0.02f, 0.025f}; const auto line = [&](V3 a, V3 b, double w, const float* rgb) { const V3 d = unit(b - a), s = unit(cross(d, ab(d.z) < 0.9 ? V3{0, 0, 1} : V3{1, 0, 0})), t = cross(s, d); V3 r[3]; for (int i = 0; i < 3; i++) r[i] = (s * fcos(i * PI * 2 / 3) + t * fsin(i * PI * 2 / 3)) * w; for (int i = 0; i < 3; i++) { const V3 p = r[i], q = r[(i + 1) % 3]; quad(a + p, b + p, b + q, a + q, rgb, 1); } };
  for (int k = 0; k <= CELLS; k++) { const double s = hi(-1, lo(1 - 1e-9, k * 2.0 / CELLS - 1)); const V3 to = {s < 0 ? -0.24 : 0.24, 0.6, 0.02}; line(to, on(s, 1, false), 0.011, cord); line(to, on(s, 4, false), 0.011, cord); } for (double x = -1; x < 2; x += 2) line({0.17 * x, -0.05, 0.02}, {0.24 * x, 0.6, 0.02}, 0.022, strap);
  stand(T, SOCKS, {v, P, N, 0, C, ix, c, 2, {}}, UNIT, false);
}
static Sited* open(Stage* S, Soil* s, int layer, int picture) { Sited* T = (Sited*)halloc(sizeof(Sited)); memset((void*)T, 0, sizeof *T); T->reds = -1; T->S = S; T->of = s; T->layer = layer; T->what = FIXED; T->which = picture; T->runs = -1; T->age = PEN.age; T->slabItem = -1; return T; }
static void make(Sited& T, const double* a) {
  switch (T.layer) {
    case lays::stuntPark: case lays::waterPark: case lays::evelJump: park(T, *(const sites::Park*)(uptr)a[1]); models::rest(); break; case lays::evelJump_chute: T.from = (void*)(uptr)a[1]; stand(T, PAINT, shapeNo(models::in(((const sites::Park*)(uptr)a[2])->model, "mesh", "chute")), UNIT, false); models::rest(); break;
    case lays::world_pad_group: case lays::world_marina_group: { const sites::Site& S = *(const sites::Site*)(uptr)a[1]; walls(T, S); lamps(T, L_NIGHT, S.lampP.n / 3, S.lampP.p, S.lampC.p); break; }
    case lays::world_helipads_group: helipads(T, *(const sites::Decks*)(uptr)a[1]); models::rest(); break; case lays::world_towns_landmarks: landmarks(T, a); break; case lays::F_mission_group: T.from = (void*)(uptr)a[1]; rings(T); break; case lays::F_chute: T.from = (void*)(uptr)a[1]; parachute(T); break;
  }
}
// the launch pad's slab, as it is for the stand there now (S; 0: none, and it isn't shown: kept for the next, often the same)
static void slab(Sited& T, sites::Site* S) { if (!S || (T.slab == S && T.made == S->made)) return; if (T.slabItem >= 0) T.drop(T.slabItem); T.slab = S; T.made = S->made; T.slabItem = walls(T, *S); }
static void end(Sited* T) { hfree(T->fans.p); hfree(T->wears.p); hfree(T->at.p); hfree(T->turning.p); hfree(T->rails.run.p); hfree(T->rails.clock.p); stood::end(T); }
static void frame(Sited& T, const Now& f) {
  Now g = f; if (T.hide > 0 && !(hyp2(f.eye[0] - T.O[0], f.eye[2] - T.O[2]) < T.hide)) g.on = 0; if (T.layer == lays::world_pad_group) slab(T, (sites::Site*)(uptr)f.of);
  float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); float* F = B + T.skins.n * WORDS; for (int i = 0; i < T.items.n; i++) F[i] = 1; if (T.slabItem >= 0 && !f.of) F[T.slabItem] = 0;
  for (int i = 0; i < T.burning.n; i++) { const Burn& b = T.burning.p[i]; F[b.item] = B[b.skin * WORDS + 2] > 0; }
  if (T.layer == lays::evelJump_chute) { const Leap* l = ((const Parks*)T.from)->leap; F[0] = l && l->seen; if (F[0]) facing(T.items.p[0].home, l->cAt, l->cTo, l->cBig); }
  if (T.layer == lays::F_chute) { const double* s = (const double*)T.from; F[0] = s[0] != 0; if (F[0]) { float* m = T.items.p[0].home; const Qt q = {s[4], s[5], s[6], s[7]}; const V3 A[3] = {rot({s[8], 0, 0}, q), rot({0, s[9], 0}, q), rot({0, 0, 0.35 + 0.65 * s[8]}, q)}; memcpy(m, UNIT, 64); for (int e = 0; e < 3; e++) { m[e * 4] = (float)A[e].x; m[e * 4 + 1] = (float)A[e].y; m[e * 4 + 2] = (float)A[e].z; m[12 + e] = (float)s[1 + e]; } } } // (afoot.h Afoot::Chute)
  if (T.layer == lays::F_mission_group) for (int k = 0; k < Race::RINGS; k++) { const Race::Ring& r = ((const Race*)T.from)->ring[k]; facing(T.items.p[k].home, r.p, r.p + r.n, r.size); }
  if (T.layer == lays::world_helipads_group) { // (the windsocks: limp in calm air, straight out in a breeze, downwind)
    const double sp = hyp2(f.wind[0], f.wind[2]), droop = 1.35 - lo(1, sp / 8) * 1.2 + fsin(f.t * 3.1) * 0.05, yaw = (sp > 0.05 ? jatan2(f.wind[0], f.wind[2]) : 0) + fsin(f.t * 2.3) * 0.08 * lo(1, sp / 3), a = fcos(droop), b = fsin(droop), c = fcos(yaw), d = fsin(yaw);
    for (int k = 0; k < T.at.n / 3; k++) { const double* p = T.at.p + k * 3; const float m[16] = {(float)c, 0, (float)-d, 0, (float)(d * b), (float)a, (float)(c * b), 0, (float)(a * d), (float)-b, (float)(a * c), 0, (float)p[0], (float)p[1], (float)p[2], 1}; memcpy(T.items.p[T.rows + k].home, m, 64); }
  }
  if (T.fans.n) { for (int i = 0; i < T.fans.n; i++) T.show(T.fans.p[i], g.on != 0); const float l = (float)((T.layer == lays::world_towns_landmarks ? 0.45 : 0.3) * floodlit(T)); if (l != T.litWas) { T.litWas = l; for (int i = 0; i < T.wears.n; i++) Kit::put(T.wears.p[i], cl::lit, l); } }
  if (T.layer == lays::world_towns_landmarks) trackside::frame(T, F); if (T.turning.n) goRound(T, f.t); T.frame(g); for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == WALLS) T.S->wall[stood::tier(T)].sync(T, (const Wreck*)(uptr)T.of->wreck);
}
}
// (tests: a helipad's picture as it is painted: 0 its deck, 1024 a side, 1 its net, 64)
EX(sitePicture) u8* sitePicture(int p) { u8* o = anew<u8>(p ? 64 * 64 * 4 : 1024 * 1024 * 4); if (p) sited::netPicture(o); else sited::deckPicture(o); return o; }
}
#include "trackside.h"

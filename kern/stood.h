// What stands in the World, set up here (things.h draws it): the street's furniture, the city's signs, its landmark bridges. What each
// wears is a row of a table (LOOKS): a program and its numbers, colours as the picture has them; what changes, the lamps by the hour and the screen's height, is the World's (scene.h Soil).
//   looks    a skin each, in the order its layer takes them; written into the Things' bank once a frame (dress), whose way it is to send what differs from the last
//   lamps    points that are seen only while they burn
//   shapes   what is stored (assets/models) comes from the host as lists (Given)
#pragma once
#include "scene.h"
namespace game {
struct Burn { i32 item, skin; }; // (points seen only while the skin they wear burns)
struct Stood : Things { Stage* S; Soil* of; i32 layer; Row<i32> looks; Row<Burn> burning; };
// a shape as the host has it: its corners, indices, whether those are 32 bits wide; its lists (0: none); its box (its middle, its half: 6 floats); how far it reaches from its place
struct Given { double corners, indices, wide, pos, nor, uv, col, ix, box, reach; };
// a landmark bridge's models as the host has them (src/bridges.js): the towers and girders, each its vertices, its five lists (u32), its own box, where it stands, its box in the world, its levels (things.h Span), and how near
// each level is drawn from (pairs); the cables, rods with a colour and a radius a corner; Low's suspenders, lines; Ultra's lights
struct Arch { double n, lists, own, at, round, span; }; struct Arches { double n, arch, reaches, reach, cables, cable, line; };

namespace stood {
enum : int { BENCHES, SHOP_SIGNS, STREET_SIGNS, SCREENS, BRIDGES, CABLES, HANGERS, NECKLACE, SHADES, ALPINE };
// skin: its program (things.h SK_*); a structure's: its colour, metalness, light, roughness; a line's or a rod's: its colour, how solid (rough); a point's: how it is seen (Lamp); a wall's: how much its
// windows shine (metal); pic: which quality's walls (-1: this one's)
struct Look { i32 skin; u32 rgb; float metal; u32 glow; float rough; i32 pic; };
static const Look LOOKS[] = {
  {SK_STD, 0xffffff, 0, 0, 0.62f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1},
  {SK_BLD, 0xffffff, 0, 0, 0, quality::LOW}, {SK_CABLE, 0, 0, 0, 0, -1}, {SK_LINE, 0x3a3c40, 0, 0, 0.7f, -1}, {SK_LAMP, 1, 0, 0, 0, -1}, {SK_BLEND, 0, 0, 0, 1, -1}, {SK_STD, 0xffffff, 0, 0, 0.75f, -1}};
// a kind of lamps: how big (m; or, sharp, pixels of the page's, the same however far off), dimmed by distance, seen through the haze, the colour over their own; field: lit with the airfield's
struct Lamp { float size; bool sharp, dim, haze, field; float rgb[3]; };
static const Lamp LAMPS[] = {{3, false, false, true, false, {3.2f, 2.2f, 1.1f}}, {4.5f, true, true, false, true, {3, 3, 3}}}; // (the street's: sodium; the airfield's own, a bridge's with them: a few pixels across, like the point sources they are)
static constexpr double SCREEN_GLOW[quality::TIERS] = {0, 1, 1.8, 2.2}; // (Times Square's by night, over what they have by day)
static void rgb(float* q, u32 c) { q[0] = (float)geom::linear(c >> 16); q[1] = (float)geom::linear(c >> 8); q[2] = (float)geom::linear(c); }
static const WeatherNums* sky(const Stood& T) { return skyOf(T.of); }
static int tier(const Stood& T) { return (int)T.S->in.tier < 0 ? 0 : (int)T.S->in.tier; }
// how much the street lamps burn; the signs' light, on early in the dusk
static double lamps(const Stood& T) { const WeatherNums* w = sky(T); return !w ? 0 : hi(w->lampsOn, w->dark > 0.6 ? 1 : 0); }
static double signs(const Stood& T) { return facade::lit(sky(T)); }
static double windows(const Stood& T) { const WeatherNums* w = sky(T); return w ? 3.5 * w->windows : 0; } // (a lit window's shine)

static void picture(float* q, int k, u32 id, u32 how) { u32* p = (u32*)q + PICS + k * 2; p[0] = id; p[1] = id ? how : 0; }
// a building's wall: the hour's light in its windows (shine: how much a lit one glows), a quality's pictures
static void walls(const Stage& S, const Soil& s, int tier, double shine, float* q) {
  double h[11]; facade::hour(skyOf(&s), (int)s.folk, s.awnings, shine, h); q[0] = q[1] = q[2] = 1; q[4] = q[5] = q[6] = (float)h[0]; q[8] = (float)h[1]; q[9] = (float)h[2]; q[10] = 0.5f; q[11] = 1; for (int k = 0; k < 8; k++) q[12 + k] = (float)h[3 + k];
  const u32 *p = S.wall[tier].pic, how = MIPS | aniso(lo(3, S.sharp())); picture(q, 0, p[Walled::COLOURS], how); picture(q, 1, p[Walled::DATA], how); picture(q, 2, p[Walled::MEAN], NEAREST); picture(q, 3, p[Walled::FACADES], NEAREST); picture(q, 4, p[Walled::CODES], NEAREST); picture(q, 5, p[Walled::HOLES], NEAREST);
}
// (a layer's: its windows shining k times as they are lit)
static void walls(const Stood& T, double k, int tier, float* q) { walls(*T.S, *T.of, tier, k * windows(T), q); }
static void row(const Stood& T, int look, float* q) {
  const Look& L = LOOKS[look]; const Soil& s = *T.of; memset(q, 0, WORDS * 4);
  switch (L.skin) {
    case SK_LAMP: { const Lamp& P = LAMPS[L.rgb]; const WeatherNums* w = sky(T); q[0] = (float)(P.size * T.S->out.pts); q[1] = !P.sharp; q[2] = (float)(P.field ? w ? w->lights : 0 : lamps(T)); q[3] = P.haze; q[4] = (float)(s.high / 2); q[5] = (float)s.ratio; q[6] = P.dim; memcpy(q + 8, P.rgb, 12); } picture(q, 0, T.S->pic(pic::glow), T.S->read(pic::glow)); return;
    case SK_CABLE: case SK_LINE: q[0] = q[1] = q[2] = 1; q[3] = L.rough; rgb(q + 4, L.rgb); q[7] = 1; if (L.skin == SK_CABLE) q[STATE + 2] = 1; return;
    case SK_BLD: walls(*T.S, s, L.pic < 0 ? tier(T) : L.pic, L.metal * windows(T), q); return;
    case SK_STD: { // (its numbers: things.h; its state: drawn from both sides, or not; writes and tests depth)
      rgb(q, L.rgb); q[3] = 1; q[8] = L.rough; q[9] = L.metal; q[12] = q[13] = 1; q[20] = q[24] = q[25] = 1; q[STATE + 1] = q[STATE + 2] = 1; if (look == BENCHES || look == ALPINE) { const int P = look == ALPINE ? pic::alpstreet : pic::street; const float k = (float)(0.42 * lamps(T)); q[4] = k; q[5] = 0.78f * k; q[6] = 0.5f * k; q[16] = 1; picture(q, 2, T.S->pic(P), T.S->read(P)); /* (the street lamps on it: its own picture, lit) */ q[21] = q[26] = 1; picture(q, 0, T.S->pic(P), T.S->read(P)); return; }
      const double k = signs(T), glow = look == SHOP_SIGNS ? 1.1 * k : look == STREET_SIGNS ? 0.3 * k : 0.5 + SCREEN_GLOW[tier(T)] * k; q[4] = q[5] = q[6] = (float)glow; q[16] = q[21] = 1; const u32 id = T.S->pic(pic::signs), how = T.S->read(pic::signs); picture(q, 0, id, how); picture(q, 2, id, how); return; }
    /* (the dark under what stands on the sidewalk; lighter where it has a real shadow too) */
    case SK_BLEND: q[3] = tier(T) >= quality::HIGH ? 0.5f : 0.8f; q[8] = 1; q[12] = q[13] = 1; q[21] = q[24] = q[25] = 1; q[STATE + 2] = 1; q[STATE + 3] = q[STATE + 4] = -2; picture(q, 0, T.S->pic(pic::blob), T.S->read(pic::blob)); return;
    default: return;
  }
}
static int wear(Stood& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(LOOKS[look].skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }
// the bank for a frame: every look's row, then which of the things may be seen
static void dress(Stood& T) {
  float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); float* F = B + T.skins.n * WORDS; for (int i = 0; i < T.items.n; i++) F[i] = 1; for (int i = 0; i < T.burning.n; i++) { const Burn& b = T.burning.p[i]; F[b.item] = B[b.skin * WORDS + 2] > 0; }
}
static Stood* open(Stage* S, Soil* s, int layer, int what, int which = 0) { Stood* T = (Stood*)halloc(sizeof(Stood)); memset((void*)T, 0, sizeof *T); T->S = S; T->of = s; T->layer = layer; T->what = what; T->which = T->rows = which; T->runs = -1; T->age = PEN.age; return T; }
static void end(Stood* T) { hfree(T->looks.p); hfree(T->burning.p); T->end_(); }

// ---- shapes of the host's
static void many(Stood& T, int look, Lists f) { // (its box, and how far it reaches from where it stands: that box's middle's distance and the farthest corner's from there)
  double b[6] = {INF, INF, INF, -INF, -INF, -INF}, c[3], far = 0; for (int i = 0; i < f.n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], f.pos[i]); b[e + 3] = hi(b[e + 3], f.pos[i]); } for (int e = 0; e < 3; e++) { c[e] = (b[e] + b[e + 3]) / 2; f.box.c[e] = (float)c[e]; f.box.h[e] = (float)((b[e + 3] - b[e]) / 2); }
  for (int i = 0; i < f.n * 3; i += 3) far = hi(far, hyp3(f.pos[i] - c[0], f.pos[i + 1] - c[1], f.pos[i + 2] - c[2])); const int s = wear(T, look); T.many(s, T.plainMesh(f), 0, 0xffffffffu, far + hyp3(c[0], c[1], c[2]));
}

// ---- New York's landmark bridges: every tower and girder (its walls Low's at every quality), then its cables, or Low's lines for them; see-through, so after what isn't. A metre and more of room round them: they are widened far off
static void bridges(Stood& T, const Arches& A) {
  auto at = [](double p) { return (const float*)(uptr)p; }; T.nReach = (i32)A.reaches; memcpy(T.reach, at(A.reach), (u32)T.nReach * 16);
  for (int k = 0; k < (int)A.n; k++) { const Arch& a = ((const Arch*)(uptr)A.arch)[k]; const uptr* q = (const uptr*)(uptr)a.lists; const void* L[5]; for (int e = 0; e < 5; e++) L[e] = (const void*)(uptr)q[e]; T.span(wear(T, BRIDGES), (int)a.n, L, at(a.own), at(a.at), at(a.round), *(const Span*)(uptr)a.span); }
  Ways w = {40, 0, 0, 9}; auto thin = [&](int look, const Given& f, int kind, int prim) { T.built(wear(T, look), {(i32)f.corners, at(f.pos), at(f.nor), 0, 0, at(f.ix), (i32)f.indices, f.wide != 0 ? 4 : 2, {}}, at(f.col), kind, prim, UNIT, w); };
  for (int k = 0; k < (int)A.cables; k++) thin(CABLES, ((const Given*)(uptr)A.cable)[k], 2, 4); if (A.line) { w.round = 1; thin(HANGERS, *(const Given*)(uptr)A.line, 0, 1); }
}
// lamps where the host says: n points and their colours
static void lights(Stood& T, int look, int n, const float* pos, const float* col) { const int s = wear(T, look), i = T.points(s, n, pos, col, 0, 0, UNIT); T.burning.push({i, s}); }

// ---- a frame. of: what it is of now (the crowd, the signs)
static void frame(Stood& T, const Now& f) { dress(T); T.frame(f); for (int k = 0; k < T.looks.n; k++) if (LOOKS[T.looks.p[k]].skin == SK_BLD) { const int p = LOOKS[T.looks.p[k]].pic; T.S->wall[p < 0 ? tier(T) : p].sync(T, (const Wreck*)(uptr)T.of->wreck); } }
}
}

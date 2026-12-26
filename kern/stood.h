// What stands in the World, set up here (things.h draws it): the roads' bridges, tubes and lamps, the baked streets' walls and railways, the street's furniture, the city's signs. What each
// wears is a row of a table (LOOKS): a program and its numbers, colours as the picture has them; what changes, the lamps by the hour and the screen's height, is the World's (scene.h Soil).
//   looks    a skin each, in the order its layer takes them; written into the Things' bank once a frame (dress), whose way it is to send what differs from the last
//   lamps    points that are seen only while they burn
//   shapes   what is stored (assets/models) comes from the host as lists (Given); a lamp post is made here
#pragma once
#include "scene.h"
namespace game {
struct Lit { i32 tile, item[2]; }; struct Burn { i32 item, skin; }; // (a road tile's lamps: its posts, their heads; points seen only while the skin they wear burns)
struct Stood : Things { Stage* S; Soil* of; i32 layer; Row<i32> looks; Row<Burn> burning; Row<Lit> lit_; u32 post; double side; };
// a shape as the host has it: its corners, indices, whether those are 32 bits wide; its lists (0: none); its box (its middle, its half: 6 floats); how far it reaches from its place
struct Given { double corners, indices, wide, pos, nor, uv, col, ix, box, reach; };
// a landmark bridge's models as the host has them (src/bridges.js): the towers and girders, each its vertices, its five lists (u32), its own box, where it stands, its box in the world, its levels (things.h Span), and how near
// each level is drawn from (pairs); the cables, rods with a colour and a radius a corner; Low's suspenders, lines; Ultra's lights
struct Arch { double n, lists, own, at, round, span; }; struct Arches { double n, arch, reaches, reach, cables, cable, line; };

namespace stood {
enum : int { CONCRETE, TUBE, TUBE_LIGHT, LAMP_POSTS, LAMP_HEADS, MASONRY, GRAVEL_BED, RAIL_DECK, RAILWAY, BENCHES, SHOP_SIGNS, STREET_SIGNS, SCREENS, BRIDGES, CABLES, HANGERS, NECKLACE };
// skin: its program (things.h SK_*); a structure's: its colour, metalness, light, roughness; a line's or a rod's: its colour, how solid (rough); a point's: how it is seen (Lamp); a wall's: how much its
// windows shine (metal); pic: its picture (a kind of Soil's; -1 none), which quality's walls (-1: this one's)
struct Look { i32 skin; u32 rgb; float metal; u32 glow; float rough; i32 pic; };
static const Look LOOKS[] = {
  {SK_STRUCT, 0x9a978f, 0, 0, 0.8f, -1}, {SK_STRUCT, 0x6e6c66, 0, 0x2a2924, 0.9f, -1}, {SK_UNLIT, 0xffffff, 0, 0, 1, -1}, {SK_POST, 0x8a8e94, 0.6f, 0, 0.45f, -1}, {SK_LAMP, 0, 0, 0, 0, -1},
  {SK_TEX, 0xffffff, 0, 0, 0.92f, soil::SLABS}, {SK_DET, 0x4e463e, 0, 0, 0.92f, soil::GRAVEL}, {SK_STRUCT, 0x9a968e, 0, 0, 0.9f, -1}, {SK_VCOL, 0xffffff, 0, 0, 0.7f, -1},
  {SK_STD, 0xffffff, 0.1f, 0, 0.7f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1}, {SK_STD, 0xffffff, 0, 0, 0.6f, -1},
  {SK_BLD, 0xffffff, 0, 0, 0, quality::LOW}, {SK_CABLE, 0, 0, 0, 0, -1}, {SK_LINE, 0x3a3c40, 0, 0, 0.7f, -1}, {SK_LAMP, 1, 0, 0, 0, -1}};
// a kind of lamps: how big (m; or, sharp, pixels of the page's, the same however far off), dimmed by distance, seen through the haze, the colour over their own; field: lit with the airfield's
struct Lamp { float size; bool sharp, dim, haze, field; float rgb[3]; };
static const Lamp LAMPS[] = {{3, false, false, true, false, {3.2f, 2.2f, 1.1f}}, {4.5f, true, true, false, true, {3, 3, 3}}}; // (the street's: sodium; the airfield's own, a bridge's with them: a few pixels across, like the point sources they are)
static constexpr float STRIP[3] = {2.2f, 1.9f, 1.3f}; // (a tube's strip of light)
static constexpr u32 ALPINE = 0xf2ece2; // (the walls' grey stone in the Alps; concrete, the picture's own colour, elsewhere)
static constexpr double SCREEN_GLOW[quality::TIERS] = {0, 1, 1.8, 2.2}; // (Times Square's by night, over what they have by day)
static void rgb(float* q, u32 c) { q[0] = ground::Skins::linear(c >> 16); q[1] = ground::Skins::linear(c >> 8); q[2] = ground::Skins::linear(c); }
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
    case SK_UNLIT: q[0] = q[1] = q[2] = 1; memcpy(q + 4, STRIP, 12); q[7] = 1; return;
    case SK_CABLE: case SK_LINE: q[0] = q[1] = q[2] = 1; q[3] = L.rough; rgb(q + 4, L.rgb); q[7] = 1; if (L.skin == SK_CABLE) q[STATE + 2] = 1; return;
    case SK_BLD: walls(*T.S, s, L.pic < 0 ? tier(T) : L.pic, L.metal * windows(T), q); return;
    case SK_STD: { // (its numbers: things.h; its state: drawn from both sides, or not; writes and tests depth)
      rgb(q, L.rgb); q[3] = 1; q[8] = L.rough; q[9] = L.metal; q[12] = q[13] = 1; q[20] = q[24] = q[25] = 1; q[STATE + 1] = q[STATE + 2] = 1; if (look == BENCHES) { q[26] = 1; return; }
      const double k = signs(T), glow = look == SHOP_SIGNS ? 1.1 * k : look == STREET_SIGNS ? 0.3 * k : 0.5 + SCREEN_GLOW[tier(T)] * k; q[4] = q[5] = q[6] = (float)glow; q[16] = q[21] = 1; const u32 id = T.S->pic(pic::signs), how = T.S->read(pic::signs); picture(q, 0, id, how); picture(q, 2, id, how); return; }
    default: rgb(q, look == MASONRY && (int)s.region == soil::SWISS ? ALPINE : L.rgb); q[3] = L.metal; if (L.glow) rgb(q + 4, L.glow); q[7] = L.rough;
      if (L.pic >= 0) { q[8] = q[9] = look == MASONRY && (int)s.region == soil::SWISS ? 2 : 1; picture(q, 0, s.pic[L.pic][0], s.pic[L.pic][1] & (aniso(1) - 1)); } return;
  }
}
static int wear(Stood& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(LOOKS[look].skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }
// the bank for a frame: every look's row, then which of the things may be seen
static void dress(Stood& T) {
  float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); float* F = B + T.skins.n * WORDS; for (int i = 0; i < T.items.n; i++) F[i] = 1; for (int i = 0; i < T.burning.n; i++) { const Burn& b = T.burning.p[i]; F[b.item] = B[b.skin * WORDS + 2] > 0; }
}
static Stood* open(Stage* S, Soil* s, int layer, int what, int which = 0) { Stood* T = (Stood*)halloc(sizeof(Stood)); memset((void*)T, 0, sizeof *T); T->S = S; T->of = s; T->layer = layer; T->what = what; T->which = T->rows = which; T->runs = -1; T->age = PEN.age; return T; }
static void end(Stood* T) { hfree(T->looks.p); hfree(T->burning.p); hfree(T->lit_.p); T->end_(); }

// ---- a street lamp: a post (a cone cut off, 6 sided, its ends closed), its arm and its head: positions and normals, 88 corners
struct Post {
  float pos[88 * 3], nor[88 * 3]; u16 ix[144]; int n, c;
  void corner(double x, double y, double z, double nx, double ny, double nz, V3 at) { float* p = pos + n * 3; float* q = nor + n * 3; const double f[3] = {(float)x, (float)y, (float)z}; p[0] = (float)(f[0] + at.x); p[1] = (float)(f[1] + at.y); p[2] = (float)(f[2] + at.z); const double a = (float)nx, b = (float)ny, d = (float)nz, l = 1 / sq(a * a + b * b + d * d); q[0] = (float)((a + 0.0) * l); q[1] = (float)((b + 0.0) * l); q[2] = (float)((d + 0.0) * l); n++; }
  void tri(int a, int b, int d) { ix[c++] = (u16)a; ix[c++] = (u16)b; ix[c++] = (u16)d; }
  void cone(double top, double foot, double h, int sides, V3 at) {
    const double lean = (foot - top) / h, half = h / 2; const int a = n; for (int y = 0; y < 2; y++) { const double r = y ? 1 * (foot - top) + top : top; for (int x = 0; x <= sides; x++) { const double t = (double)x / sides * (PI * 2), s = fsin(t), k = fcos(t), l = 1 / sq(s * s + lean * lean + k * k); corner(r * s, -(double)y * h + half, r * k, s * l, lean * l, k * l, at); } }
    for (int x = 0; x < sides; x++) { const int p = a + x, q = p + sides + 1; tri(p, q, p + 1); tri(q, q + 1, p + 1); }
    for (int e = 0; e < 2; e++) { const double y = e ? -half : half, up = e ? -1 : 1, r = e ? foot : top; const int m = n; for (int x = 0; x < sides; x++) corner(0, y, 0, 0, up, 0, at); const int o = n; for (int x = 0; x <= sides; x++) { const double t = (double)x / sides * (PI * 2); corner(r * fsin(t), y, r * fcos(t), 0, up, 0, at); } for (int x = 0; x < sides; x++) if (e) tri(o + x + 1, o + x, m + x); else tri(o + x, o + x + 1, m + x); }
  }
  void box(double w, double h, double d, V3 at) {
    struct Face { i8 u, v, f, su, sv, sf; }; static const Face F[6] = {{2, 1, 0, -1, -1, 1}, {2, 1, 0, 1, -1, -1}, {0, 2, 1, 1, 1, 1}, {0, 2, 1, 1, -1, -1}, {0, 1, 2, 1, -1, 1}, {0, 1, 2, -1, -1, -1}}; const double S[3] = {w, h, d};
    for (const Face& f : F) { const int a = n; for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { double p[3], q[3] = {0, 0, 0}; p[f.u] = (x * S[f.u] - S[f.u] / 2) * f.su; p[f.v] = (y * S[f.v] - S[f.v] / 2) * f.sv; p[f.f] = S[f.f] / 2 * f.sf; q[f.f] = f.sf; corner(p[0], p[1], p[2], q[0], q[1], q[2], at); } tri(a, a + 2, a + 1); tri(a + 2, a + 3, a + 1); }
  }
};
static u32 lampPost(Things& T) {
  Post* P = azero<Post>(1); P->cone(0.07, 0.12, 7.4, 6, {0, 3.5, 0}); P->box(0.08, 0.08, 1.5, {0, 7.15, 0.65}); P->box(0.28, 0.12, 0.6, {0, 7.05, 1.25});
  double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < P->n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], P->pos[i]); b[e + 3] = hi(b[e + 3], P->pos[i]); } Box B; for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) * 0.5); B.h[e] = (float)((b[e + 3] - b[e]) * 0.5 + 1); } /* (a metre wider) */
  static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf L[2] = {{P->pos, (u32)P->n * 12}, {P->nor, (u32)P->n * 12}}; return T.mesh(P->n, A, 2, L, 2, P->ix, P->c, B, 2);
}

// ---- the road tiles' (roadTiles.h): bridges, tubes and their strips of light out of a tile's block, its lamps
// (a tile is seen while the camera is within ROADS_FAR of its circle, its middle less 0.71 x its side: its box's nearest point is at most about 0.21 x its side nearer than that)
static constexpr double SQUARE = 250, BLOCK = 125, FAR_FORM = 2500; // (m: the squares a tile's bridges and tubes are drawn by, its posts': whole, half to three quarters of the posts were out of the picture; a bridge's square in its far form from there on: past it the full one was New York's bridges at 0.04 of a pixel a triangle)
static void roadTile(Stood& T, const u8* B, double far) {
  static const i32 LOOK[3] = {CONCRETE, TUBE, TUBE_LIGHT}; for (int q = 0; q < 3; q++) {
    const int s = 64 + q * 8, nv = countIn(B, s) / 3, wide = nv > 65535 ? 4 : 2, np = countIn(B, s + 2) / 11, nf = np ? countIn(B, s + 3) : 0; if (!nv) continue; const double* A = inBlock<double>(B, s + 2); const u32* F = inBlock<u32>(B, s + 3);
    Stretch* P = anew<Stretch>(np + 1); for (int k = 0; k < np; k++, A += 11) { P[k].from = (u32)A[0]; P[k].count = (u32)A[1]; for (int e = 0; e < 6; e++) P[k].box[e] = (float)A[4 + e]; } const void* f = F; if (nf && wide == 2) { u16* c = anew<u16>(nf + 1); for (int k = 0; k < nf; k++) c[k] = (u16)F[k]; f = c; }
    const Ways W = {q ? 25.0 : -1, -1, 1, 0, far, np ? 0 : SQUARE, (double)np, (double)(uptr)P, (double)nf, (double)(uptr)f, (double)(uptr)inBlock<i32>(B, s + 4), FAR_FORM}; /* (25: the tubes and their strips just after the ground: they lie under it, which rejects them by depth; the bridges before: they cover ground and water) */
    T.built(wear(T, LOOK[q]), {nv, inBlock<float>(B, s), inBlock<float>(B, s + 1), 0, 0, inBlock<u8>(B, s + 5), countIn(B, s + 5), wide, {}}, 0, 0, 4, UNIT, W);
  }
}
static void roadLamps(Stood& T, int tile, int n, const float* P, const float* H, double far) {
  for (int k = 0; k < T.lit_.n; k++) if (T.lit_.p[k].tile == tile) { for (const int i : T.lit_.p[k].item) { T.drop(i); for (int b = 0; b < T.burning.n; b++) if (T.burning.p[b].item == i) T.burning.p[b--] = T.burning.p[--T.burning.n]; } T.lit_.p[k] = T.lit_.p[--T.lit_.n]; break; } if (!n) return;
  if (!T.post) T.post = lampPost(T); const double kerb = ground::KERB_FAR[tier(T)] * 2, D[2] = {kerb, kerb + 0.21 * T.side}; Lit L = {tile, {0, 0}}; const int a = wear(T, LAMP_POSTS), b = wear(T, LAMP_HEADS); L.item[0] = T.posts(a, T.post, n, P, BLOCK, D); // (a post past that is under 0.15 of a pixel wide)
  double q[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; if (H[i] < q[e]) q[e] = H[i]; if (H[i] > q[e + 3]) q[e + 3] = H[i]; } float r[7]; for (int e = 0; e < 6; e++) r[e] = (float)(q[e] + (e < 3 ? -3 : 3)); r[6] = (float)far; L.item[1] = T.points(b, n, H, 0, 0, 0, UNIT, r); T.burning.push({L.item[1], b}); T.lit_.push(L);
}
// what has been built since the last frame, or had its lamps placed again over a baked chunk. -> how many (the tiles are told they were taken once it is sent)
static int roads(Stood& T, RoadTiles* g) {
  const int n = g ? g->fresh(2) : 0; const double far = ground::ROADS_FAR[tier(T)] + 0.21 * T.side;
  for (int k = 0; k < n; k++) { const i32* q = g->told.p + k * 6; if (q[1]) roadTile(T, (const u8*)(uptr)(u32)q[1], far); else roadLamps(T, q[0], q[5], (const float*)(uptr)(u32)q[3], (const float*)(uptr)(u32)q[4], far); } return n;
}

// ---- shapes of the host's
static void many(Stood& T, int look, Lists f) { // (its box, and how far it reaches from where it stands: that box's middle's distance and the farthest corner's from there)
  double b[6] = {INF, INF, INF, -INF, -INF, -INF}, c[3], far = 0; for (int i = 0; i < f.n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], f.pos[i]); b[e + 3] = hi(b[e + 3], f.pos[i]); } for (int e = 0; e < 3; e++) { c[e] = (b[e] + b[e + 3]) / 2; f.box.c[e] = (float)c[e]; f.box.h[e] = (float)((b[e + 3] - b[e]) / 2); }
  for (int i = 0; i < f.n * 3; i += 3) far = hi(far, hyp3(f.pos[i] - c[0], f.pos[i + 1] - c[1], f.pos[i + 2] - c[2])); const int s = wear(T, look); T.many(s, T.plainMesh(f), 0, 0xffffffffu, far + hyp3(c[0], c[1], c[2]));
}

// ---- New York's landmark bridges: every tower and girder (its walls Low's at every quality), then its cables, or Low's lines for them; see-through, so after what isn't. A metre and more of room round them: they are widened far off
static void bridges(Stood& T, const Arches& A) {
  auto at = [](double p) { return (const float*)(uptr)p; }; T.nReach = (i32)A.reaches; memcpy(T.reach, at(A.reach), (u32)T.nReach * 16);
  for (int k = 0; k < (int)A.n; k++) { const Arch& a = ((const Arch*)(uptr)A.arch)[k]; const uptr* q = (const uptr*)(uptr)a.lists; const void* L[5]; for (int e = 0; e < 5; e++) L[e] = (const void*)(uptr)q[e]; T.span(wear(T, BRIDGES), (int)a.n, L, at(a.own), at(a.at), at(a.round), *(const Span*)(uptr)a.span); }
  Ways w = {40, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0}; auto thin = [&](int look, const Given& f, int kind, int prim) { T.built(wear(T, look), {(i32)f.corners, at(f.pos), at(f.nor), 0, 0, at(f.ix), (i32)f.indices, f.wide != 0 ? 4 : 2, {}}, at(f.col), kind, prim, UNIT, w); };
  for (int k = 0; k < (int)A.cables; k++) thin(CABLES, ((const Given*)(uptr)A.cable)[k], 2, 4); if (A.line) { w.round = 1; thin(HANGERS, *(const Given*)(uptr)A.line, 0, 1); }
}
// lamps where the host says: n points and their colours
static void lights(Stood& T, int look, int n, const float* pos, const float* col) { const int s = wear(T, look), i = T.points(s, n, pos, col, 0, 0, UNIT); T.burning.push({i, s}); }

// ---- a frame. of: what it is of now (the roads' tiles, the crowd, the signs, the lining)
static void frame(Stood& T, const Now& f, double* out) { if (T.layer == lays::world_roadGroup_structures) out[1] = roads(T, (RoadTiles*)(uptr)f.of); dress(T); T.frame(f); for (int k = 0; k < T.looks.n; k++) if (LOOKS[T.looks.p[k]].skin == SK_BLD) { const int p = LOOKS[T.looks.p[k]].pic; T.S->wall[p < 0 ? tier(T) : p].sync(T, (const Wreck*)(uptr)T.of->wreck); } }
}
}

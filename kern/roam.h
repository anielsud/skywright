// What goes about, set up here (things.h draws it): the street's cars, their contact shadows and lamps, a city's traffic signals, the birds. What each is made of is here: its shapes, stored
// (motors.h) or a few of three's (geom.h), and what they wear, a row of a table (LOOKS); what changes, the picture's height, is the World's (scene.h Soil). Where they are: traffic.h, movers.h.
#pragma once
#include "stood.h"
#include "geom.h"
#include "motors.h"
namespace game {
struct Roam : Things { Stage* S; Soil* of; i32 layer; Row<i32> looks; };
namespace roam {
enum : int { CARS_, BLOB, LAMPS_, METAL, SIGNAL_HEAD, SIGNAL_LAMP, BIRD, GULL, WHITE_SAIL };
// a look: its program (things.h SK_*), its colour as written, its metalness, how rough, how solid; how: below; its pictures (stage.h pic; -1 none)
enum : int { DARK_ = 1, BOTH_ = 2, PAINTED_ = 4, TINTED_ = 8, GLARE = 16, OVER = 32, UNLIT_ = 64 }; // (writes no depth; seen from both sides; a colour laid on where its second picture says; a colour a record; as bright as it is, whatever the light; drawn as if nearer than what it lies on; not lit)
struct Look { i32 skin; u32 rgb; float metal, rough, solid; i32 how, pic, more; };
static const Look LOOKS[] = {
  {SK_MASK, 0xffffff, 1, 1, 1, PAINTED_ | TINTED_, pic::cars, pic::cars_data}, {SK_BLEND, 0, 0, 1, 0.8f, DARK_ | OVER | UNLIT_, pic::blob, -1}, {SK_LAMP, 0, 0, 0, 1, 0, pic::glow, -1},
  {SK_STD, 0x2f3a34, 0.4f, 0.6f, 1, 0, -1, -1}, {SK_STD, 0x1a1a14, 0, 0.5f, 1, 0, -1, -1}, {SK_STD, 0xffffff, 0, 1, 1, TINTED_ | GLARE | UNLIT_, -1, -1},
  {SK_STD, 0x2a2a2a, 0, 1, 1, BOTH_, -1, -1}, {SK_STD, 0xe8e8e8, 0, 1, 1, BOTH_, -1, -1}, {SK_STD, 0xffffff, 0, 1, 1, BOTH_, -1, -1}};
static constexpr float SHADED = 0.5f; // (the blob's under real shadows: High, Ultra)
static constexpr double LAMP_SIZE = 1.4; static constexpr float LAMP_LIGHT = 3; // (the cars' lamps: m across, how bright)
static int tier(const Roam& T) { return (int)T.S->in.tier < 0 ? 0 : (int)T.S->in.tier; }
static int sized(const Roam& T, int p) { return tier(T) >= quality::HIGH ? p : p == pic::cars ? (int)pic::cars_half : p == pic::cars_data ? (int)pic::cars_data_half : p; } // (the cars' pictures: half as big below High)
static void row(const Roam& T, int look, float* q) {
  const Look& L = LOOKS[look]; memset(q, 0, WORDS * 4); const int p[2] = {L.pic, L.more}; for (int k = 0; k < 2; k++) if (p[k] >= 0) { const int f = sized(T, p[k]); stood::picture(q, k, T.S->pic(f), T.S->read(f)); }
  if (L.skin == SK_LAMP) { q[0] = (float)(LAMP_SIZE * T.S->out.pts); q[1] = 1; q[2] = L.solid; q[3] = 1; q[4] = (float)(T.of->high / 2); q[5] = (float)T.of->ratio; q[8] = q[9] = q[10] = LAMP_LIGHT; return; }
  const auto has = [&](int h) { return (L.how & h) ? 1.0f : 0.0f; };
  for (int k = 0; k < 3; k++) q[k] = (float)geom::linear(L.rgb >> (16 - k * 8)); q[3] = look == BLOB && tier(T) >= quality::HIGH ? SHADED : L.solid; q[8] = L.rough; q[9] = L.metal; q[12] = q[13] = 1; q[20] = !(L.how & UNLIT_); q[21] = L.pic >= 0; q[22] = L.more >= 0; q[23] = has(PAINTED_); q[24] = !(L.how & GLARE); q[25] = 1; q[27] = has(TINTED_);
  float* s = q + STATE; s[0] = has(BOTH_) * 2; s[1] = !(L.how & DARK_); s[2] = 1; if (L.how & OVER) s[3] = s[4] = -2; if (L.skin == SK_MASK) s[5] = 0.5f;
}
static int wear(Roam& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(LOOKS[look].skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }
static Roam* open(Stage* S, Soil* s, int layer, int what, int which = 0) { Roam* T = (Roam*)halloc(sizeof(Roam)); memset((void*)T, 0, sizeof *T); T->S = S; T->of = s; T->layer = layer; T->what = what; T->which = T->rows = which; T->runs = what == BOATS_ ? 0 : -1; T->age = PEN.age; return T; }
static void end(Roam* T) { hfree(T->looks.p); T->end_(); }
static void frame(Roam& T, const Now& f) { float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); for (int i = 0; i < T.items.n; i++) B[T.skins.n * WORDS + i] = 1; T.frame(f); }

// a shape drawn many times, reaching r from its place
static int many(Roam& T, int look, geom::Shape& B, double r) { int wide = 0; const void* ix = B.I.n ? B.corners(wide) : 0; const int s = wear(T, look); return T.many(s, T.plainMesh({B.at(), B.P.p, B.N.p, B.U.p, B.C.n ? B.C.p : 0, ix, B.I.n, wide, B.box()}), 0, 0xffffffffu, r); }

// ---- the street's: a shape an item in its order (motors.h trMotors), the soft dark patch under each car (its contact with the road: without it a car on Low, with no shadows, seems to hover; on High it is
// lighter, under the real shadow; 15 cm up: road meshes stand a little above the lane line the cars follow), then the lamps, a list as long as it can be
static void cars(Roam& T, const Street& s) {
  using namespace motors; const Motors& M = *(const Motors*)s.motors; Open O(M); Vec<i32> n; geom::Shape B; { int v, i; roomFor(M, s, v, i); B.P.need(v * 3); B.N.need(v * 3); B.U.need(v * 2); B.I.need(i); }
  for (int k = 0; k < s.nm; k++) { if (!M.type[s.kinds[k]].on) continue; for (int p = 0; p < PARTS_; p++) { motors::Body b; if (!body(O, s.kinds[k], p, b)) continue; n.push(b.nv); n.push(b.ni); memcpy(B.P.add(b.nv * 3), b.pos, b.nv * 12); memcpy(B.N.add(b.nv * 3), b.nor, b.nv * 12); memcpy(B.U.add(b.nv * 2), b.uv, b.nv * 8); memcpy(B.I.add(b.ni), b.ix, b.ni * 4); } }
  T.shapes(wear(T, CARS_), n.n / 2, n.p, B.P.p, B.N.p, B.U.p, B.I.p); { geom::Shape Q; Q.plane(1, 1); Q.moved(0, geom::turned(0, -PI / 2)); Q.moved(0, geom::shift(0, 0.15, 0)); many(T, BLOB, Q, 4); }
  const int most = s.nMove * 4; float* none = azero<float>(most * 3 + 1); T.points(wear(T, LAMPS_), most, none, none, 0, 0, UNIT);
}
// a crossroads' poles, an arm and a head over each way in, three lamps a head
static void signals(Roam& T) {
  { geom::Shape B; B.cylinder(0.09, 0.11, 5.2, 6); B.moved(0, geom::shift(0, 2.6, 0)); many(T, METAL, B, B.reach()); } { geom::Shape B; B.box(0.08, 0.08, 3.2); B.moved(0, geom::shift(0, 5, 1.6)); many(T, METAL, B, B.reach()); }
  { geom::Shape B; B.box(0.34, 1, 0.28); B.moved(0, geom::shift(0, 4.4, 3)); many(T, SIGNAL_HEAD, B, B.reach()); } { geom::Shape B; B.circle(0.11, 10); B.moved(0, geom::shift(0, 0, 0.145)); many(T, SIGNAL_LAMP, B, B.reach()); }
}
// a bird: a wing either side and a tail, flat (its wings beat by its record: traffic.h); gulls on the islands, dark ones elsewhere
static void birds(Roam& T, bool gulls) {
  static const float P[27] = {0, 0, -0.25f, 0, 0, 0.3f, -1.1f, 1, 0.1f, 0, 0, -0.25f, 1.1f, 1, 0.1f, 0, 0, 0.3f, 0, 0, -0.35f, 0, 0.05f, 0.35f, 0, -0.1f, 0.4f}; geom::Shape B; for (int i = 0; i < 9; i++) B.corner(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 0, 0, 0, 0, 0); B.flat(); many(T, gulls ? GULL : BIRD, B, B.reach(1.5));
}
}
}

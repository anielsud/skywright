// What goes about, set up here (things.h draws it): the street's cars, their contact shadows and lamps, a city's traffic signals, the birds. What each is made of is here: its shapes, stored
// (motors.h) or a few of three's (geom.h), and what they wear, a row of a table (LOOKS); what changes, the picture's height, is the World's (scene.h Soil). Where they are: traffic.h, movers.h.
#pragma once
#include "stood.h"
#include "geom.h"
#include "motors.h"
namespace game {
struct Roam : Things { Stage* S; Soil* of; i32 layer; Row<i32> looks; const float* own; i32 ownWords; }; // (own: where the numbers of paints that aren't of the table are, rigs.h: a look under 0 is how far on from there; ownWords: whole rows, pictures and all, and T's to let go of: props.h)
namespace roam {
enum : int { CARS_, BLOB, LAMPS_, METAL, SIGNAL_HEAD, SIGNAL_LAMP, BIRD, GULL, WHITE_SAIL, SLAB, PANE, ROCK, GLINT, SOOT, BURNT, TOP_WALLS, ROLLING, LIT_, RACEWAY_ };
// a look: its program (things.h SK_*), its colour as written, its metalness, how rough, how solid; how: below; its pictures (stage.h pic; -1 none)
enum : int { DARK_ = 1, BOTH_ = 2, PAINTED_ = 4, TINTED_ = 8, GLARE = 16, OVER = 32, UNLIT_ = 64, SHADED_ = 128, LAID = 256 }; // (writes no depth; seen from both sides; a colour laid on where its second picture says; a colour a record; as bright as it is, whatever the light; drawn as if nearer than what it lies on; not lit; its corners have colours; as OVER, further)
struct Look { i32 skin; u32 rgb; float metal, rough, solid; i32 how, pic, more; };
static const Look LOOKS[] = {
  {SK_MASK, 0xffffff, 1, 1, 1, PAINTED_ | TINTED_, pic::cars, pic::cars_data}, {SK_BLEND, 0, 0, 1, 0.8f, DARK_ | OVER | UNLIT_, pic::blob, -1}, {SK_LAMP, 0, 0, 0, 1, 0, pic::glow, -1},
  {SK_STD, 0x2f3a34, 0.4f, 0.6f, 1, 0, -1, -1}, {SK_STD, 0x1a1a14, 0, 0.5f, 1, 0, -1, -1}, {SK_STD, 0xffffff, 0, 1, 1, TINTED_ | GLARE | UNLIT_, -1, -1},
  {SK_STD, 0x2a2a2a, 0, 1, 1, BOTH_, -1, -1}, {SK_STD, 0xe8e8e8, 0, 1, 1, BOTH_, -1, -1}, {SK_STD, 0xffffff, 0, 1, 1, BOTH_, -1, -1}, // (then debris.h's: a chunk's walls, its window; rubble; glass, bright as it tumbles; soot; a hollow's inside; a falling top's walls)
  {SK_STD, 0xffffff, 0, 0.6f, 1, TINTED_ | SHADED_, -1, -1}, {SK_STD, 0xffffff, 0, 0.18f, 1, TINTED_ | SHADED_, -1, -1}, {SK_STD, 0xffffff, 0, 1, 1, TINTED_, -1, -1}, {SK_STD, 0xffffff, 0.4f, 0.06f, 1, TINTED_ | BOTH_, -1, -1},
  {SK_BLEND, 0xffffff, 0, 1, 1, DARK_ | LAID | UNLIT_, pic::soot, -1}, {SK_HOLLOW, 0x2a221c, 0, 0, 1, 0, -1, -1}, {SK_BLD, 0, 0, 0, 0, 0, -1, -1}, {SK_TRAIN, 0xffffff, 1, 1, 1, TINTED_ | SHADED_, pic::trains, pic::trains_data}, {SK_STD, 0xffffff, 0, 1, 1, TINTED_ | GLARE | UNLIT_, -1, -1}, {SK_TRAIN, 0xffffff, 1, 1, 1, TINTED_ | SHADED_, pic::raceway, pic::raceway_data}}; // (the last three: a train's cars; their lamps; the race circuit's buildings, made as the trains are)
static constexpr float SHADED = 0.5f; // (the blob's under real shadows: High, Ultra)
static constexpr double FLOOD = 0.5; // (how much of their colour the race circuit's buildings give back of its floodlights)
static constexpr double TRAIN_LIGHT = 1.1; // (how bright a train's windows are by night)
static constexpr double LAMP_SIZE = 1.4; static constexpr float LAMP_LIGHT = 3; // (the cars' lamps: m across, how bright)
static int tier(const Roam& T) { return (int)T.S->in.tier < 0 ? 0 : (int)T.S->in.tier; }
static int trainPic(const Roam& T, int p) { return T.S->fact[fact::city] > 0 ? p : p + pic::trains2 - pic::trains; } // (New York's cars have pictures of their own)
static int sized(const Roam& T, int p) { if (p >= pic::trains && p <= pic::trains_more) p = trainPic(T, p); return tier(T) >= quality::HIGH ? p : p == pic::cars ? (int)pic::cars_half : p == pic::cars_data ? (int)pic::cars_data_half : p == pic::trains ? (int)pic::trains_half : p == pic::trains2 ? (int)pic::trains2_half : p == pic::raceway ? (int)pic::raceway_half : p; } // (the cars' pictures: half as big below High)
static void row(const Roam& T, int look, float* q) {
  if (look < 0) { memset(q, 0, WORDS * 4); memcpy(q, T.own - look, (T.ownWords ? T.ownWords : PICS) * 4); return; }
  const Look& L = LOOKS[look]; memset(q, 0, WORDS * 4); const int p[2] = {L.pic, L.more}; for (int k = 0; k < 2; k++) if (p[k] >= 0) { const int f = sized(T, p[k]); stood::picture(q, k, T.S->pic(f), T.S->read(f)); }
  if (L.skin == SK_LAMP) { q[0] = (float)(LAMP_SIZE * T.S->out.pts); q[1] = 1; q[2] = L.solid; q[3] = 1; q[4] = (float)(T.of->high / 2); q[5] = (float)T.of->ratio; q[8] = q[9] = q[10] = LAMP_LIGHT; return; }
  if (L.skin == SK_BLD) { stood::walls(*T.S, *T.of, tier(T), 0, q); return; }
  const auto has = [&](int h) { return (L.how & h) ? 1.0f : 0.0f; };
  for (int k = 0; k < 3; k++) q[k] = (float)geom::linear(L.rgb >> (16 - k * 8)); q[3] = look == BLOB && tier(T) >= quality::HIGH ? SHADED : L.solid; if (L.skin == SK_HOLLOW) return; q[8] = L.rough; q[9] = L.metal; q[12] = q[13] = 1; q[20] = !(L.how & UNLIT_); q[21] = L.pic >= 0; q[22] = L.more >= 0; q[23] = has(PAINTED_); q[24] = !(L.how & GLARE); q[25] = 1; q[26] = has(SHADED_); q[27] = has(TINTED_);
  if (L.skin == SK_TRAIN) { const bool own = look == RACEWAY_; const int more = own ? (int)pic::raceway_more : trainPic(T, pic::trains_more); stood::picture(q, 2, T.S->pic(more), T.S->read(more)); stood::picture(q, 3, T.S->pic(pic::trains_close), T.S->read(pic::trains_close)); q[12] = 25 / 4096.0f; q[13] = (own ? 400 : 60) / 4096.0f; if (own) { const WeatherNums* n = skyOf(T.of); q[14] = n ? (float)(FLOOD * hi(0, lo(1, (n->lightsK - 0.3) / 0.35))) : 0; } /* (its floodlights, as sited.h floodlit has them) */ /* (from one figure to the next, one line's sign to the next: tools/models/trains/coach.py under) */ const WeatherNums* w = skyOf(T.of); q[4] = q[5] = q[6] = (float)(w ? TRAIN_LIGHT * w->windows : 0); }
  float* s = q + STATE; s[0] = has(BOTH_) * 2; s[1] = !(L.how & DARK_); s[2] = 1; if (L.how & OVER) s[3] = s[4] = -2; if (L.how & LAID) { s[3] = -4; s[4] = -8; } if (L.skin == SK_MASK) s[5] = 0.5f;
}
static int wear(Roam& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(LOOKS[look].skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }
static int wearOwn(Roam& T, int skin, const float* p) { const int look = -(int)(p - T.own); for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; T.looks.push(look); T.skins.push(skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }
static Roam* open(Stage* S, Soil* s, int layer, int what, int which = 0) { Roam* T = (Roam*)halloc(sizeof(Roam)); memset((void*)T, 0, sizeof *T); T->S = S; T->of = s; T->layer = layer; T->what = what; T->which = T->rows = which; T->runs = what == BOATS_ ? 0 : -1; T->age = PEN.age; return T; }
static void end(Roam* T) { hfree(T->looks.p); if (T->ownWords) hfree((void*)T->own); T->end_(); }
static void dress(Roam& T) { float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); for (int i = 0; i < T.items.n; i++) B[T.skins.n * WORDS + i] = 1; }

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
// ---- the boats: what each is of, its corners' colours and one paint for them all (src/materials.js M.paint, gloss)
static build::Coat gloss(int rough, int bump) {
  build::Coat c; memset(&c, 0, sizeof c); for (double& v : c.c) v = 1; c.glowK = c.sheenRough = c.opacity = c.env = c.ao = 1; c.metal = 0.15; c.rough = 0.38; c.cc = 0.8; c.ccRough = 0.15; c.bump = 1.2; c.grime = 0.32;
  c.type = build::PHYSICAL; c.side = build::FRONT; c.f = build::P_WRITES | build::P_TESTS | build::P_TINTED | build::P_FOG | build::P_TONED; c.blend = 1; c.src = 204; c.dst = 205; c.map[build::M_ROUGH] = rough; c.map[build::M_BUMP] = bump; c.kind = build::KIND_PLAIN; c.relief = -1; return c;
}
// (a picture of a paint has a number, the module's; here the i-th from 1 of those worn by a corner's first place: whose it was makes no difference, a layer has its own pictures by them)
static int painted(Roam& T, int i, int p) {
  static const double LIES[9] = {1, 0, 0, 0, -1, 0, 0, 1, 1}; int k = 1; for (; k < PIX.n; k++) if (!PIX.p[k].channel && !PIX.p[k].neutral && !PIX.p[k].px && !--i) break; while (k >= PIX.n && i > 0) { AtHome h; k = build::pictureOf(0); i--; } // (LIES: its rows are the other way up)
  T.picture(k, T.S->pic(p), T.S->read(p), 1, 0, LIES); return k;
}
static void hull(geom::Shape& B, u32 cabin, bool mast) {
  const u32 HULL = 0xf2f2ee; int k = B.at(); B.box(3.4, 1.4, 10); B.moved(k, geom::shift(0, 0.4, 0)); B.tint(k, HULL);
  k = B.at(); B.cylinder(0, 1.7, 3, 4); B.moved(k, geom::sized(1, 1, 0.45)); B.moved(k, geom::turned(1, PI / 4)); B.moved(k, geom::turned(0, -PI / 2)); B.moved(k, geom::shift(0, 0.4, -6.4)); B.tint(k, HULL);
  k = B.at(); B.box(2.6, 1.6, 3.5); B.moved(k, geom::shift(0, 1.8, 0.8)); B.tint(k, cabin); if (mast) { k = B.at(); B.cylinder(0.08, 0.1, 12, 32); B.moved(k, geom::shift(0, 7, 0)); B.tint(k, 0xdddddd); }
}
static void boats(Roam& T, Movers& m) {
  static const u32 CABIN[2] = {0xc8102e, 0x1d4e89}; geom::Shape B; painting::Range kind[4], R[BOATS]; bool had[4] = {}; double M[BOATS * 16]; m.place();
  for (int i = 0; i < m.nB; i++) { const bool mast = m.B[i].mast != 0; const int k = (i & 1) * 2 + mast; if (!had[k]) { had[k] = true; const int v = B.at(), c = B.I.n; hull(B, CABIN[i & 1], mast); kind[k] = {0, v, B.at() - v, c, B.I.n - c}; } R[i] = kind[k]; R[i].part = i; for (int e = 0; e < 16; e++) M[i * 16 + e] = m.T[i][e]; }
  T.coats.push(gloss(painted(T, 1, pic::grime), painted(T, 2, pic::panels))); T.rowsOf(m.nB, m.T[0]);
  painting::Attr A[painting::NA] = {}; A[painting::POS] = {B.P.p, 3, 0, 0}; A[painting::NOR] = {B.N.p, 3, 0, 0}; A[painting::UV] = {B.U.p, 2, 0, 0}; A[painting::COL] = {B.C.p, 3, 0, 0}; T.vehicle(0, A, B.I.p, 4, R, m.nB, M, 0, 0, Things::ERR, false, UNIT);
  { geom::Shape Q; Q.plane(5, 10); Q.moved(0, geom::turned(1, PI / 2)); Q.moved(0, geom::shift(0, 7, 1.5)); many(T, WHITE_SAIL, Q, Q.reach(1.5)); }
}
// a crossroads' poles, an arm and a head over each way in, three lamps a head
static void signals(Roam& T) {
  { geom::Shape B; B.cylinder(0.09, 0.11, 5.2, 6); B.moved(0, geom::shift(0, 2.6, 0)); many(T, METAL, B, B.reach()); } { geom::Shape B; B.box(0.08, 0.08, 3.2); B.moved(0, geom::shift(0, 5, 1.6)); many(T, METAL, B, B.reach()); }
  { geom::Shape B; B.box(0.34, 1, 0.28); B.moved(0, geom::shift(0, 4.4, 3)); many(T, SIGNAL_HEAD, B, B.reach()); } { geom::Shape B; B.circle(0.11, 10); B.moved(0, geom::shift(0, 0, 0.145)); many(T, SIGNAL_LAMP, B, B.reach()); }
}
// shape k of the trains' (trainsDraw.h) as it is stored; none, or broken: false
static bool stored(models::Text t, Lists& L) {
  using namespace models; if (!t.n) return false; int n, m, q, w, v, i; const float* P = take<float>(in(t, "pos"), n); const i8* N = take<i8>(in(t, "nor"), m); const float* U = take<float>(in(t, "uv"), q); const u8 *C = take<u8>(in(t, "lit"), w), *W = take<u8>(in(t, "place"), v); u16* I = take<u16>(in(t, "idx"), i);
  n /= 3; if (!n || m != n * 3 || q != n * 2 || w != n || v != n || !i) return false; float *nor = anew<float>(m), *col = anew<float>(m); for (int e = 0; e < m; e++) { nor[e] = N[e] / 127.0f; col[e] = e % 3 == 0 ? C[e / 3] / 255.0f : e % 3 == 1 ? W[e / 3] / 255.0f : 0; } L = {n, P, nor, U, col, I, i, 2, {}}; return true;
}
// the trains' cars (trainsDraw.h): a shape an item, in its order; one there is none of (a wagon's lamps): a speck
static Box boxed(const float* P, int n, double& r) { double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], P[i]); b[e + 3] = hi(b[e + 3], P[i]); } Box B; double q = 0; for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2); const double v = hi(ab(b[e]), ab(b[e + 3])); q += v * v; } r = sq(q); return B; }
static void trains_(Roam& T) { using namespace trains; for (int k = 0; k < SHAPES; k++) { Lists L; geom::Shape B; if (!models::here() || !stored(models::in(models::in(models::STORE->trains, NAME_[k / FORMS]), FORM_[k % FORMS]), L)) { B.plane(.01, .01); B.tint(0, 0xffffff); L = {B.at(), B.P.p, B.N.p, B.U.p, B.C.p, B.I.p, B.I.n, 4, {}}; } double r = 0; L.box = boxed(L.pos, L.n, r); T.many(wear(T, k % FORMS >= HEAD ? LIT_ : ROLLING), T.plainMesh(L), 0, 0xffffffffu, r); }
  if (raceway::here()) for (int k = 0; k < raceway::SHAPES; k++) { Lists L; geom::Shape B; if (!models::here() || !stored(models::in(models::in(models::STORE->raceway, raceway::NAME[k / raceway::FORMS]), raceway::FORM[k % raceway::FORMS]), L)) { B.plane(.01, .01); B.tint(0, 0xffffff); L = {B.at(), B.P.p, B.N.p, B.U.p, B.C.p, B.I.p, B.I.n, 4, {}}; } double r = 0; L.box = boxed(L.pos, L.n, r); T.many(wear(T, RACEWAY_), T.plainMesh(L), 0, 0xffffffffu, r); } models::rest(); }
// a bird: a wing either side and a tail, flat (its wings beat by its record: traffic.h); gulls on the islands, dark ones elsewhere
static void birds(Roam& T, bool gulls) {
  static const float P[27] = {0, 0, -0.25f, 0, 0, 0.3f, -1.1f, 1, 0.1f, 0, 0, -0.25f, 1.1f, 1, 0.1f, 0, 0, 0.3f, 0, 0, -0.35f, 0, 0.05f, 0.35f, 0, -0.1f, 0.4f}; geom::Shape B; for (int i = 0; i < 9; i++) B.corner(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 0, 0, 0, 0, 0); B.flat(); many(T, gulls ? GULL : BIRD, B, B.reach(1.5));
}
}
}

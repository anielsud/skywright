// The airport set up for drawing (things.h draws it), from what its World's module keeps of it (airport.h): the paved ground, the lamps, the approach's lights (the PAPI, the rabbit), the terminal area and
// its far form, the parked planes' stand-ins, the radar's aerial, the beacon, the windsock, the signs, the name board, the fence. A layer each (setup.h), made in the World's own module.
//   LOOKS      what a thing wears: a program, its numbers, its picture; glow: how it shines while the windows are lit. Written into the Things' bank once a frame, whose way it is to send what differs
//   LAMPS      the kinds of points; all but the PAPI's, which burn by day too, as bright as the weather has the airfield's lights
//   pictures   painted here when a layer first wants one (airpaint.h); the layer's own, and go with it
//   planes     the parked ones themselves are the vehicles' (src/gfx/layers/airportArea.js); their stand-ins, which are the airport's, come when they are placed (Airport::planes)
#pragma once
#include "stood.h"
#include "airpaint.h"
namespace game { namespace airport { static double wordsWide(const char* s) { return airpaint::Brush::across(s, airpaint::LETTERS); } }
namespace airside {
enum : int { STRIP_A, STRIP_B, TAXIWAY, LINK, APRON, POOLS, GRAIN, CHEVRONS, CHAIN, SIGNS, BOARD, LETTERS, LINES, SLABS, TAR, PICS_N, SECOND = PICS_N, SIGNS2 = SECOND + 4, BOARD2, LETTERS2, PICS_ALL, NONE = -1 }; // (from SECOND on: the place's other airport's own: its runways, its words)
struct Airside : Stood { airport::Airport* A; u32 pic[PICS_ALL]; };
// (w, h: a picture's size, 0: as the airport has it; format; repeats: across 1, along 2; slant: how sharp at a slant at most, a power of 2)
struct Painted { i32 w, h, format; u8 repeats, slant; };
static const Painted PAINTED[PICS_N] = {{512, 4096, SRGBA8, 0, 4}, {512, 4096, SRGBA8, 0, 4}, {128, 256, SRGBA8, 2, 3}, {128, 512, SRGBA8, 2, 3}, {1024, 2048, SRGBA8, 0, 3}, {256, 512, SRGBA8, 0, 0}, {256, 256, SRGBA8, 3, 3}, {256, 256, SRGBA8, 2, 3}, {64, 64, SRGBA8, 1, 3}, {2048, 0, SRGBA8, 0, 3}, {1536, 64, SRGBA8, 0, 3}, {1536, 64, RGBA8, 0, 0}, {128, 256, SRGBA8, 2, 4}, {512, 512, SRGBA8, 3, 3}, {512, 512, SRGBA8, 3, 3}};
// the apron's stands and its floodlights' masts (x, z), as src/airportPlan.js has them
static constexpr double STANDS[6][2] = {{200, -160}, {200, -80}, {190, 40}, {230, 160}, {200, 100}, {200, -20}}, MASTS[5][2] = {{104, -196}, {104, 196}, {104, 0}, {326, -196}, {326, 30}};
enum : int { RUNWAY_A, RUNWAY_B, TAXI, LINKS, APRON_, ASPHALT, SHOULDERS, PADS, FENCE, FACES, NAME, BEACON_, SOCK_, WALLS, L_FIELD, L_MASTS, L_PAPI, L_RABBIT, TARMAC, CONCRETE_, EDGES, OVERRUN, LINED, RUNWAY2, FACES2 = RUNWAY2 + 4, NAME2 };
struct Look { i32 skin; u32 rgb; float rough, metal; u32 glow; i32 map, lit; float across, along, slope, steps; u8 side; float clear; }; // (map, lit: its picture and its light's; across, along: how often it repeats; side: 2 both; clear: how clear a texel may be. Lamps: rgb their kind)
static const Look LOOKS[] = {
  {SK_STD, 0xffffff, 0.85f, 0, 0, STRIP_A, NONE, 1, 1, -1, -6, 0, 0}, {SK_STD, 0xffffff, 0.85f, 0, 0, STRIP_B, NONE, 1, 1, -1, -6, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0, TAXIWAY, NONE, 1, 45, -1, -4, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0, LINK, NONE, 1, 1, -1, -4, 0, 0},
  {SK_STD, 0xffffff, 0.9f, 0, 0xffffff, APRON, POOLS, 1, 1, -1, -4, 0, 0}, {SK_STD, 0x55565a, 0.92f, 0, 0, GRAIN, NONE, 20, 20, -1, -4, 0, 0}, {SK_STD, 0x77777a, 0.95f, 0, 0, GRAIN, NONE, 2, 120, -1, -4, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0, CHEVRONS, NONE, 1, 1, -1, -4, 0, 0},
  {SK_MASK, 0xffffff, 0.6f, 0.3f, 0, CHAIN, NONE, 1, 1, 0, 0, 2, 0.5f}, {SK_STD, 0xffffff, 0.6f, 0, 0x3a3a3a, SIGNS, SIGNS, 1, 1, 0, 0, 0, 0}, {SK_STD, 0xffffff, 0.6f, 0, 0x9cc8ff, BOARD, LETTERS, 1, 1, 0, 0, 0, 0},
  {SK_STD, 0x40ff80, 1, 0, 0, NONE, NONE, 1, 1, 0, 0, 0, 0}, {SK_STD, 0xffffff, 0.8f, 0, 0, NONE, NONE, 1, 1, 0, 0, 2, 0}, {SK_BLD, 0xffffff}, {SK_LAMP, 0}, {SK_LAMP, 1}, {SK_LAMP, 2}, {SK_LAMP, 3},
  {SK_STD, 0xffffff, 0.92f, 0, 0, TAR, NONE, 1, 1, -1, -3, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0x38332a, SLABS, SLABS, 1, 1, -1, -3, 0, 0}, {SK_STD, 0xd8d8dc, 0.95f, 0, 0, TAR, NONE, 1, 1, -1, -3, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0, CHEVRONS, NONE, 1, 1, -1, -4, 0, 0}, {SK_STD, 0xffffff, 0.9f, 0, 0, LINES, NONE, 1, 1, -1, -5, 0, 0},
  {SK_STD, 0xffffff, 0.85f, 0, 0, SECOND, NONE, 1, 1, -1, -6, 0, 0}, {SK_STD, 0xffffff, 0.85f, 0, 0, SECOND + 1, NONE, 1, 1, -1, -6, 0, 0}, {SK_STD, 0xffffff, 0.85f, 0, 0, SECOND + 2, NONE, 1, 1, -1, -6, 0, 0}, {SK_STD, 0xffffff, 0.85f, 0, 0, SECOND + 3, NONE, 1, 1, -1, -6, 0, 0},
  {SK_STD, 0xffffff, 0.6f, 0, 0x3a3a3a, SIGNS2, SIGNS2, 1, 1, 0, 0, 0, 0}, {SK_STD, 0xffffff, 0.6f, 0, 0x9cc8ff, BOARD2, LETTERS2, 1, 1, 0, 0, 0, 0}}; // (from TARMAC, five: a real airport's paving; its aprons are floodlit at night)
struct Lamp { float size; bool sharp, dim, always; }; // (sharp: pixels, the same however far off, like the point sources they are; else metres; dim: less bright far off, or rows of them pile up into blobs)
static const Lamp LAMPS[] = {{4.5f, true, true, false}, {3.2f, false, false, false}, {7, true, false, true}, {6, true, true, false}};
static constexpr double AREA_FAR = 2500, PLANES_FAR = 800; // (m, at the flight camera's 60°: from there on only the area's big faces, the parked planes as a prism a part)

// where the area's forms change: round its middle, a real one's further off by how far it reaches
static Swap areaOf(const airport::Airport& A) { if (!A.real) return {{270, A.y + 10, 0}, AREA_FAR, 1, 0}; const plan::Real& R = plan::own(A.real); return {{(R.x0 + R.x1) / 2, A.y + 10, (R.z0b + R.z1) / 2}, AREA_FAR + 600, 1, 0}; }

// ---- the pictures
// which it is: whose, its kind, and for a runway which of them
struct Which { const airport::Airport* A; int kind, r; };
static Which which(const airport::Airport& A, int p) { if (p < SECOND) return {&A, p, p == STRIP_B}; return {A.next ? A.next : &A, p >= SIGNS2 ? SIGNS + p - SIGNS2 : STRIP_A, p >= SIGNS2 ? 0 : p - SECOND}; }
// an airport with more than two runways: its pictures are of their ends, SHORT / 2 m each, and of the middle a MID m long piece again and again
static constexpr double SHORT = 1500, MID = 100; static bool brief(const airport::Airport& A) { return A.nRw > 2; }
// one as it is painted, bottom row first; plain: without its words
static void size(const airport::Airport& A, int p, int& w, int& h) { const Which W = which(A, p); w = PAINTED[W.kind].w; h = !PAINTED[W.kind].h ? (int)W.A->picH : W.kind <= STRIP_B && brief(*W.A) ? 2048 : PAINTED[W.kind].h; }
static u8* texels(const airport::Airport& A_, int p_, bool plain = false) {
  int w, h; size(A_, p_, w, h); const Which Q = which(A_, p_); const airport::Airport& A = *Q.A; const int p = Q.kind, r = Q.r; u8* o = anew<u8>(w * h * 4); const bool said = p <= STRIP_B && !plain; // (a strip: the numbers at its ends)
  switch (p) {
    case STRIP_A: case STRIP_B: airpaint::strip(w, h, brief(A) ? SHORT : A.len, brief(A) ? A.way_[r].wide : A.wide, (u32)(101 + ab(A.at[r])), said ? A.ends[r][0] : 0, said ? A.ends[r][1] : 0, o); break; case TAXIWAY: airpaint::taxiway(0, 201, o); break; case LINK: airpaint::taxiway(1, 202, o); break;
    case APRON: airpaint::apron(301, STANDS[0], 6, !plain, o); break; case POOLS: airpaint::floodlit(MASTS[0], 5, o); break; case GRAIN: airpaint::grain(w, o); break; case CHEVRONS: airpaint::chevrons(o); break; case CHAIN: airpaint::chainLink(o); break;
    case LINES: airpaint::lines(w, h, o); break; case SLABS: airpaint::slabs(w, o); break; case TAR: airpaint::tar(w, o); break; case SIGNS: airpaint::faces(A.panels.p, A.panels.n, w, h, o); break; default: airpaint::board(A.title, p == LETTERS, o);
  } return o;
}
static void paint(Airside& T, int p) { if (T.pic[p]) return; int w, h; size(*T.A, p, w, h); T.pic[p] = T.texture(w, h, PAINTED[which(*T.A, p).kind].format, Kit::levels(w > h ? w : h)); T.texels(T.pic[p], w, h, texels(*T.A, p), (u32)(w * h * 4)); Kit::mips(T.pic[p]); }
static u32 read(const Airside& T, int p) { const Painted& P = PAINTED[which(*T.A, p).kind]; return MIPS | (P.repeats & 1 ? 1 << 4 : 0) | (P.repeats & 2 ? 1 << 6 : 0) | aniso(lo((int)P.slant, T.S->sharp())); }

// ---- what they wear
static void row(const Airside& T, int look, float* q) {
  const Look& L = LOOKS[look]; const Soil& s = *T.of; memset(q, 0, WORDS * 4); const WeatherNums* w = stood::sky(T);
  if (L.skin == SK_BLD) { stood::walls(T, 1, stood::tier(T), q); return; }
  if (L.skin == SK_LAMP) { const Lamp& P = LAMPS[L.rgb]; q[0] = (float)(P.size * T.S->out.pts); q[1] = !P.sharp; q[2] = P.always ? 1 : w ? (float)w->lights : 0; q[4] = (float)(s.high / 2); q[5] = (float)s.ratio; q[6] = P.dim; q[8] = q[9] = q[10] = 3; stood::picture(q, 0, T.S->pic(pic::glow), T.S->read(pic::glow)); return; }
  stood::rgb(q, L.rgb); q[3] = 1; q[8] = L.rough; q[9] = L.metal; q[12] = L.across; q[13] = L.along; if (L.glow) { float e[3]; stood::rgb(e, L.glow); const double k = stood::windows(T); for (int c = 0; c < 3; c++) q[4 + c] = (float)(e[c] * k); }
  q[16] = L.lit >= 0; q[20] = look != BEACON_; q[21] = L.map >= 0; q[24] = q[25] = 1; q[26] = look == SOCK_; float* z = q + STATE; z[0] = L.side; z[1] = z[2] = 1; z[3] = L.slope; z[4] = L.steps; z[5] = L.clear;
  if (L.map >= 0) stood::picture(q, 0, T.pic[L.map], read(T, L.map)); if (L.lit >= 0) stood::picture(q, 2, T.pic[L.lit], read(T, L.lit));
}
static int wear(Airside& T, int look) { for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == look) return k; const Look& L = LOOKS[look]; if (L.skin == SK_STD || L.skin == SK_MASK) { if (L.map >= 0) paint(T, L.map); if (L.lit >= 0) paint(T, L.lit); } T.looks.push(look); T.skins.push(L.skin); row(T, look, T.bank() + (T.skins.n - 1) * WORDS); return T.skins.n - 1; }

// ---- its shapes
static Box round(const float* p, int n) { double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; b[e] = lo(b[e], p[i]); b[e + 3] = hi(b[e + 3], p[i]); } Box B; for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2 + 1e-3); } return B; }
struct Solid { // (one of a few corners, made here: places, normals, where in its picture, colours)
  Vec<float> pos, nor, uv, col; Vec<u16> ix;
  void corner(double x, double y, double z, double nx, double ny, double nz, double u, double v) { const float p[3] = {(float)x, (float)y, (float)z}, q[3] = {(float)nx, (float)ny, (float)nz}; for (float e : p) pos.push(e); for (float e : q) nor.push(e); uv.push((float)u); uv.push((float)v); }
  void tri(int a, int b, int c) { ix.push((u16)a); ix.push((u16)b); ix.push((u16)c); }
  int n() const { return pos.n / 3; }
  Lists lists() { return {n(), pos.p, nor.p, uv.p, col.n ? col.p : 0, ix.p, ix.n, 2, round(pos.p, n())}; }
};
static void at(float* m, double x, double y, double z) { memcpy(m, UNIT, 64); m[12] = (float)x; m[13] = (float)y; m[14] = (float)z; }
// a level rectangle, its picture's top to -z (turned: a quarter round, to -x)
static void paved(Airside& T, int look, double w, double l, double x, double up, double z, bool turned = false) {
  Solid s; for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { const double a = i ? w / 2 : -w / 2, b = j ? -l / 2 : l / 2; s.corner(turned ? -b : a, turned ? a : b, 0, 0, 0, 1, i, 1 - j); } s.tri(0, 2, 1); s.tri(2, 3, 1);
  const float m[16] = {1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, (float)x, (float)(T.A->y + up), (float)z, 1}; T.single(wear(T, look), s.lists(), m, false);
}
// what lies flat or is seen through (airport.h); fours: two triangles every four corners, else three corners one
static void flat(Airside& T, int look, const airport::Flat& F, double up, bool fours) {
  const int n = F.pos.n / 3; if (!n) return; u16* ix = 0; if (fours) { static const u8 Q[6] = {0, 2, 1, 2, 3, 1}; ix = anew<u16>(n / 4 * 6 + 1); for (int i = 0; i < n / 4 * 6; i++) ix[i] = (u16)(i / 6 * 4 + Q[i % 6]); }
  float m[16]; at(m, 0, up, 0); T.single(wear(T, look), {n, F.pos.p, F.nor.p, F.uv.p, 0, ix, fours ? n / 4 * 6 : 0, 2, round(F.pos.p, n)}, m, false);
}
// a real one's: its runways as they lie (a later one broken where it crosses an earlier, whose markings go on), its own paving. second: it is the place's other airport
static void strips(Airside& T, bool second) {
  const airport::Airport& A = second ? *T.A->next : *T.A; for (int r = 0; r < A.nRw; r++) { const airport::Way& W = A.way_[r]; const double H = W.len / 2;
    /* its stretches, each a line across at its start and its end: how far along it is on the left edge and on the right */
    struct Line { double l, r; }; Line cut[10] = {{-H, -H}}; int n = 1; const auto meet = [&](const airport::Way& O, double u, double side) { const double a = O.across(W.X(u, 0), W.Z(u, 0)), k = O.across(W.X(u, 1), W.Z(u, 1)) - a; return (side - a) / k; };
    for (int q = 0; q < r; q++) { const airport::Way& O = A.way_[q]; const double v = W.along(O.x, O.z), k = O.across(W.X(0, 1), W.Z(0, 1)) - O.across(W.X(0, 0), W.Z(0, 0)); if (ab(k) < 0.5) continue; const double m = meet(O, 0, 0); (void)v; if (ab(m) > H || ab(O.along(W.X(0, m), W.Z(0, m))) > O.len / 2) continue;
      const double s = k > 0 ? 1 : -1; const Line a = {meet(O, -W.wide / 2, -s * O.wide / 2), meet(O, W.wide / 2, -s * O.wide / 2)}, b = {meet(O, -W.wide / 2, s * O.wide / 2), meet(O, W.wide / 2, s * O.wide / 2)}; int at = n; while (at > 1 && cut[at - 1].l > a.l) { cut[at + 1] = cut[at - 1]; at--; } /* (in their order along it) */ cut[at] = a; cut[at + 1] = b; n += 2; }
    cut[n++] = {H, H}; Solid s; const auto piece = [&](Line a, Line b, double ta, double tb, bool flip) { /* (ta, tb: how far along the picture a runway point is: v * tb + ta) */ const int o = s.n(); for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { const Line& e = j ? a : b; const double u = i ? W.wide / 2 : -W.wide / 2, v = i ? e.r : e.l; s.corner(W.X(u, v), 0, W.Z(u, v), 0, 1, 0, flip ? 1 - i : i, 0.5 - (v * tb + ta)); } s.tri(o, o + 1, o + 2); s.tri(o + 2, o + 1, o + 3); };
    for (int k = 0; k < n; k += 2) { const Line a = cut[k], b = cut[k + 1]; if (!brief(A)) { piece(a, b, 0, 1 / W.len, false); continue; }
      const double E = SHORT / 2 - MID, L = W.len - 2 * E, m = jround(L / MID), step = L / m; const auto part = [&](double v0, double v1, double ta, double tb, bool flip) { Line p = {hi(a.l, v0), hi(a.r, v0)}, q = {lo(b.l, v1), lo(b.r, v1)}; if (p.l < q.l || p.r < q.r) piece({lo(p.l, q.l), lo(p.r, q.r)}, q, ta, tb, flip); };
      part(-H, -H + E, (H - SHORT / 2) / SHORT, 1 / SHORT, false); part(H - E, H, (SHORT / 2 - H) / SHORT, 1 / SHORT, false); /* the ends as they are; between them the MID m before the picture's middle, every other one turned over */
      for (int e = 0; e < m; e++) { const double v0 = H - E - (e + 1) * step; part(v0, v0 + step, -v0 / step * MID / SHORT, MID / step / SHORT, e % 2 != 0); } }
    float m[16]; at(m, 0, A.y + 0.05, 0); T.single(wear(T, second ? RUNWAY2 + r : RUNWAY_A + r), s.lists(), m, false); }
  static const int LOOK[airport::Own::KINDS] = {TARMAC, CONCRETE_, EDGES, OVERRUN}; static const double UP[airport::Own::KINDS] = {0.03, 0.03, 0.025, 0.035}; for (int k = 0; k < airport::Own::KINDS; k++) flat(T, LOOK[k], A.paved[k], UP[k], false); flat(T, LINED, A.lines, 0.04, true);
}
static void ground(Airside& T) {
  if (T.A->real) { strips(T, false); if (T.A->next) strips(T, true); return; } const airport::Airport& A = *T.A; for (int r = 0; r < A.nRw; r++) paved(T, RUNWAY_A + r, A.wide, A.len, A.at[r], 0.05, 0); paved(T, TAXI, plan::TAXI_X1 - plan::TAXI_X0, A.len, (plan::TAXI_X0 + plan::TAXI_X1) / 2, 0.03, 0);
  static const double Z[3] = {880, -880, 0}; for (const double z : Z) { paved(T, LINKS, 22, 60, 50, 0.03, z, true); paved(T, ASPHALT, 160, 22, -100, 0.03, z); } paved(T, APRON_, 232, 400, 214, 0.03, 0); /* (the connectors: to the taxiway, and between the runways) */
  flat(T, SHOULDERS, A.edge, 0.025, true); flat(T, PADS, A.blast, 0.03, true);
}
// a building's mesh (airport.h), at x, y, z; form: which of the area's it is in
static int building(Airside& T, const airport::Mesh& M, double x, double y, double z, int form) {
  if (!M.n) return -1; const int n = (int)M.n, ni = (int)M.ni, wide = n > 65535 ? 4 : 2; const void* ix = M.idx; if (wide == 2) { u16* o = anew<u16>(ni + 1); for (int i = 0; i < ni; i++) o[i] = (u16)M.idx[i]; ix = o; } float m[16]; at(m, x, y, z);
  const int k = T.building(wear(T, WALLS), {n, M.pos, 0, M.uv, 0, ix, ni, wide, round(M.pos, n)}, M.nor, M.col, M.atl, azero<u8>(n + 1), m); T.items.p[k].form = form; return k;
}
// the parked planes' stand-ins, near the terminal and far from it: one mesh, drawn in either
static void planes(Airside& T) {
  const int k = building(T, T.A->planes, 0, 0, 0, AS_MID), s = wear(T, WALLS); if (k < 0) return; const u32 m = T.items.p[k].mesh; const int f = T.add(ONE, m, T.draw(m, T.wearing(s), T.how(s, UNIT)), UNIT); T.items.p[f].form = AS_FAR; const double* c = T.A->park; T.F.park = {{c[0], c[1], c[2]}, PLANES_FAR, 1, T.F.park.far}; T.F.gone = &T.A->away;
}

// ---- its lamps
struct Lights { Vec<float> pos, col; double y; void put(double x, double z, u32 rgb, double up = 0.4) { float c[3]; stood::rgb(c, rgb); pos.push((float)x); pos.push((float)(y + up)); pos.push((float)z); for (float e : c) col.push(e); } };
static void shine(Airside& T, int look, int n, const float* pos, const float* col, const void* ix = 0, int ni = 0) { if (!n) return; const int s = wear(T, look), i = T.points(s, n, pos, col, ix, ni, UNIT); T.burning.push({i, s}); }
static void lights(Airside& T, const airport::Airport& A) {
  using namespace plan; const double W = A.wide / 2, H = A.len / 2; Lights L; L.y = A.y;
  if (A.real) {
    for (int r = 0; r < A.nRw; r++) { const airport::Way& R = A.way_[r]; const double W = R.wide / 2, H = R.len / 2; const auto put = [&](double u, double v, u32 rgb, double up = 0.4) { L.put(R.X(u, v), R.Z(u, v), rgb, up); };
      for (double v = -H; v <= H; v += 60) { put(-W - 1, v, 0xfff0c0); put(W + 1, v, 0xfff0c0); } for (double q = -W; q <= W; q += 4) { put(q, H + 2, 0x30ff60); put(q, -H - 2, 0xff3030); }
      for (double v = -H + 7.5; v < H; v += 15) put(0, v, v < -H + 300 ? 0xff4030 : 0xfff6e8, 0.06); static const double D[3] = {9, 10.5, 12}; for (double v = H - 60; v > H - 900; v -= 30) for (int s = -1; s <= 1; s += 2) for (const double d : D) put(s * d, v, 0xfff6e8, 0.06); }
    for (int i = 0; i + 1 < A.blue.n; i += 2) L.put(A.blue.p[i], A.blue.p[i + 1], 0x3070ff); for (int i = 0; i + 1 < A.green.n; i += 2) L.put(A.green.p[i], A.green.p[i + 1], 0x30ff70, 0.06);
    shine(T, L_FIELD, L.pos.n / 3, L.pos.p, L.col.p); shine(T, L_MASTS, A.mastP.n / 3, A.mastP.p, A.mastC.p); shine(T, L_FIELD, A.lampP.n / 3, A.lampP.p, A.lampC.p); return;
  }
  for (int r = 0; r < A.nRw; r++) { const double x = A.at[r]; for (double z = -H; z <= H; z += 60) { L.put(x - W - 1, z, 0xfff0c0); L.put(x + W + 1, z, 0xfff0c0); } for (double q = -W; q <= W; q += 4) { L.put(x + q, H + 2, 0x30ff60); L.put(x + q, -H - 2, 0xff3030); } }
  for (double z = -H; z <= H; z += 40) if (!(ab(z - CONNECT[0]) < 16 || ab(z - CONNECT[1]) < 16 || ab(z - CONNECT[2]) < 16)) L.put(TAXI_X0, z, 0x3070ff); /* (on airport.h's fixtures; none on the apron's side) */
  for (const double c : CONNECT) for (int s = -1; s <= 1; s += 2) for (double x = W + 8; x < TAXI_X0; x += 14) L.put(x, c + s * 12, 0x3070ff);
  /* in the pavement: the runway's middle (white, the last 300 m red), the touchdown zone's bars over the first 900 m of each 36, the taxiway's middle (green) and out over the connectors */
  for (int r = 0; r < A.nRw; r++) { const double x = A.at[r]; for (double z = -H + 7.5; z < H; z += 15) L.put(x, z, z < -H + 300 ? 0xff4030 : 0xfff6e8, 0.06); static const double D[3] = {9, 10.5, 12}; for (double z = H - 60; z > H - 900; z -= 30) for (int s = -1; s <= 1; s += 2) for (const double d : D) L.put(x + s * d, z, 0xfff6e8, 0.06); }
  for (double z = -H; z <= H; z += 15) L.put((TAXI_X0 + TAXI_X1) / 2, z, 0x30ff70, 0.06); for (const double c : CONNECT) for (double x = W + 3; x < TAXI_X0; x += 7.5) L.put(x, c, 0x30ff70, 0.06);
  shine(T, L_FIELD, L.pos.n / 3, L.pos.p, L.col.p); shine(T, L_MASTS, A.mastP.n / 3, A.mastP.p, A.mastC.p); shine(T, L_FIELD, A.lampP.n / 3, A.lampP.p, A.lampC.p);
}
// the PAPI's four lamps left of the first runway twice, white then red, and a run of four for each count of white ones
static void papi(Airside& T, const airport::Airport& A, Field& F, int port) {
  const airport::Way R = A.real ? A.way_[0] : airport::Way{0, 0, A.len, A.wide, 1, 0}; const double z = R.len / 2 - 300; float p[24], c[24]; u16 ix[20]; for (int k = 0; k < 8; k++) { const double u = -R.wide / 2 - 12 - k % 4 * 9; p[k * 3] = (float)R.X(u, z); p[k * 3 + 1] = (float)(A.y + 1); p[k * 3 + 2] = (float)R.Z(u, z); c[k * 3] = 1; c[k * 3 + 1] = c[k * 3 + 2] = k < 4 ? 1 : 0.1f; }
  for (int w = 0; w < 5; w++) for (int k = 0; k < 4; k++) ix[w * 4 + k] = (u16)(k < w ? k : 4 + k); { const double u = -R.wide / 2 - 25; F.at = {R.X(u, z), A.y, R.Z(u, z)}; } F.papi(); const auto lie = [](const void* q, u32 n) { u8* o = anew<u8>((int)n); memcpy(o, q, n); return o; }; const int i = T.points(wear(T, L_PAPI), 8, (const float*)lie(p, 96), (const float*)lie(c, 96), lie(ix, 40), 20, UNIT); T.items.p[i].port = port;
}
// the rabbit: a lamp a row of the approach's lights, every runway's in a run
static void rabbit(Airside& T, const airport::Airport& A) {
  using namespace plan; const int R = ALS_ROWS;
  if (A.real) { const int m = A.rabbit.n / 3, E = m / R; if (!m) return; u16* ix = anew<u16>(m); for (int i = 0; i < m; i++) ix[i] = (u16)(i % E * R + i / E); T.rows = R; shine(T, L_RABBIT, m, A.rabbit.p, 0, ix, m); T.items.p[T.items.n - 1].across = E; return; }
  const int n = A.nRw * R; Vec<float> p; for (int r = 0; r < A.nRw; r++) for (int k = R; k >= 1; k--) { p.push((float)A.at[r]); p.push((float)(A.y + 1.6)); p.push((float)(A.len / 2 + ALS_START + k * ALS_STEP)); } u16* ix = anew<u16>(n); for (int i = 0; i < n; i++) ix[i] = (u16)(i % A.nRw * R + i / A.nRw); T.rows = R; shine(T, L_RABBIT, n, p.p, 0, ix, n); T.items.p[T.items.n - 1].across = A.nRw;
}

// ---- the small things
static void beacon(Airside& T, const airport::Airport& A) { // (a ball 0.6 m across the half, 8 by 6; it flashes white and green)
  Solid s; constexpr int W = 8, H = 6; for (int y = 0; y <= H; y++) { const double v = (double)y / H, o = y == 0 ? 0.5 / W : y == H ? -0.5 / W : 0; for (int x = 0; x <= W; x++) { const double u = (double)x / W, a = u * PI * 2, b = v * PI, p[3] = {-0.6 * fcos(a) * fsin(b), 0.6 * fcos(b), 0.6 * fsin(a) * fsin(b)}, l = hyp3(p[0], p[1], p[2]); s.corner(p[0], p[1], p[2], p[0] / l, p[1] / l, p[2] / l, u + o, 1 - v); } }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int a = y * (W + 1) + x + 1, b = a - 1, c = b + W + 1, d = c + 1; if (y) s.tri(a, b, d); if (y != H - 1) s.tri(b, c, d); }
  float m[16], g[3]; const double* q = A.beacon; at(m, q[0], q[1], q[2]); T.single(wear(T, BEACON_), s.lists(), m, false); stood::rgb(g, 0x40ff80); for (int k = 0; k < 3; k++) { T.blink[0][k] = 5; T.blink[1][k] = g[k] * 5; }
}
static V3 sockAt(const airport::Airport& A) { if (A.real) { const plan::Real& R = plan::own(A.real); return {R.sock[0], A.y, R.sock[1]}; } return {-45, A.y, 600}; } // (left of the first runway, by its threshold)
// a cone's or a cylinder's wall, upright, r0 at the top, r1 at the foot, in `rings`
static void wall(Solid& s, double r0, double r1, double h, int sides, int rings) {
  const int o = s.n(); const double lean = (r1 - r0) / h; for (int y = 0; y <= rings; y++) { const double v = (double)y / rings, r = v * (r1 - r0) + r0; for (int x = 0; x <= sides; x++) { const double u = (double)x / sides, a = u * (PI * 2), n = fsin(a), c = fcos(a), l = sq(n * n + lean * lean + c * c); s.corner(r * n, -v * h + h / 2, r * c, n / l, lean / l, c / l, u, 1 - v); } }
  for (int x = 0; x < sides; x++) for (int y = 0; y < rings; y++) { const int a = o + y * (sides + 1) + x, b = a + sides + 1; if (r0 > 0 || y) s.tri(a, b, a + 1); if (r1 > 0 || y != rings - 1) s.tri(b, b + 1, a + 1); }
}
static void sock(Airside& T, const airport::Airport& A_, Field& F, int port) { const V3 at_ = sockAt(A_); const double SOCK_X = at_.x, SOCK_Z = at_.z;
  Solid s; wall(s, 0, 0.7, 4, 12, 5); for (int i = 0; i < s.n(); i++) { float *p = s.pos.p + i * 3, *n = s.nor.p + i * 3; const float y = p[1], b = n[1]; p[1] = p[2]; p[2] = 2 - y; n[1] = n[2]; n[2] = -b; const bool white = (int)fl(p[2] / 0.81) % 2; s.col.push(1); s.col.push(white ? 1 : 0.35f); s.col.push(white ? 1 : 0.05f); } /* (laid along z, its mouth at 0; red and white bands) */
  float m[16]; at(m, SOCK_X, A_.y + 7.6, SOCK_Z); F.at = {SOCK_X, A_.y + 7.6, SOCK_Z}; { const int k = T.single(wear(T, SOCK_), s.lists(), m, false); T.items.p[k].port = port; } /* (the list may move as it grows) */
  /* its pole: a car's white paint (src/materials.js M.paint), as the vehicles' programs draw it */
  Solid q; wall(q, 0.1, 0.12, 8, 8, 1); for (int e = 0; e < 2; e++) { const double y = e ? -4 : 4, up = e ? -1 : 1, r = e ? 0.12 : 0.1; const int o = q.n(); for (int x = 0; x < 8; x++) q.corner(0, y, 0, 0, up, 0, 0.5, 0.5); const int k = q.n(); for (int x = 0; x <= 8; x++) { const double a = (double)x / 8 * (PI * 2), c = fcos(a), n = fsin(a); q.corner(r * n, y, r * c, 0, up, 0, c * 0.5 + 0.5, n * 0.5 * up + 0.5); } for (int x = 0; x < 8; x++) if (e) q.tri(k + x + 1, k + x, o + x); else q.tri(k + x, k + x + 1, o + x); }
  build::Coat c; memset((void*)&c, 0, sizeof c); float w[3]; stood::rgb(w, 0xdddddd); for (int k = 0; k < 3; k++) c.c[k] = w[k]; c.glowK = 1; c.rough = 0.38; c.metal = 0.15; c.cc = 0.8; c.ccRough = 0.15; c.sheenRough = c.opacity = c.env = c.ao = 1; c.bump = 1.2; c.grime = 0.32; c.type = build::PHYSICAL; c.f = build::P_WRITES | build::P_TESTS | build::P_FOG | build::P_TONED; c.blend = 1; c.src = 204; c.dst = 205; c.kind = build::KIND_PLAIN; c.relief = -1;
  static const int P[2][2] = {{build::M_ROUGH, pic::grime}, {build::M_BUMP, pic::panels}}; for (const auto& p : P) { int k; { AtHome h; k = build::pictureOf(0); } c.map[p[0]] = k; static const double DOWN[9] = {1, 0, 0, 0, -1, 0, 0, 1, 1}; T.picture(k, T.S->pic(p[1]), T.S->read(p[1]), 1, 0, DOWN); } T.coats.push(c);
  const int n = q.n(); const Box all = round(q.pos.p, n); painting::Attr A[painting::NA] = {}; A[painting::POS] = {q.pos.p, 3, 0, 0}; A[painting::NOR] = {q.nor.p, 3, 0, 0}; A[painting::UV] = {q.uv.p, 2, 0, 0}; const painting::Range R = {0, 0, n, 0, q.ix.n}; at(m, SOCK_X, A_.y + 4, SOCK_Z); double M[16]; for (int k = 0; k < 16; k++) M[k] = m[k]; T.vehicle(T.coats.n - 1, A, q.ix.p, 2, &R, 1, M, 0, &all, 0, true, m);
}
static void board(Airside& T, const airport::Airport& A, int look) { // (on the roof slab's edge, facing the apron)
  const double* b = A.board; Solid s; const double w = b[3], h = b[4]; for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) s.corner(i ? w / 2 : -w / 2, j ? -h / 2 : h / 2, 0, 0, 0, 1, i, 1 - j); s.tri(0, 2, 1); s.tri(2, 3, 1); const float c = (float)fcos(b[5]), e = (float)fsin(b[5]), m[16] = {c, 0, -e, 0, 0, 1, 0, 0, e, 0, c, 0, (float)b[0], (float)b[1], (float)b[2], 1}; T.single(wear(T, look), s.lists(), m, false);
}

// ---- a layer of it made, in its World's module. dressed: the materials told (setup.h)
static Airside* open(Stage* S, Soil* s, int layer, airport::Airport* A) {
  static const i32 WHAT[][2] = {{lays::world_papi, PAPI}, {lays::world_rabbit, RABBIT}, {lays::world_radar, RADAR}, {lays::world_sock, SOCK}, {lays::world_beacon, BEACON}, {lays::world_airportLOD, AREA}}; Airside* T = (Airside*)halloc(sizeof(Airside)); memset((void*)T, 0, sizeof *T); T->S = S; T->of = s; T->layer = layer; T->what = FIXED; for (const auto& w : WHAT) if (w[0] == layer) T->what = w[1]; T->runs = -1; T->age = PEN.age; T->A = A; return T;
}
static void make(Airside& T) {
  if (T.layer == lays::airport_ground) { ground(T); return; }
  for (const airport::Airport* q = T.A; q; q = q->next) { const airport::Airport& A = *q; const bool first = q == T.A; Field& F = first ? T.F : T.F2; const int port = first ? 1 : 2; const auto mine = [&](int k) { if (k >= 0) T.items.p[k].port = port; };
    switch (T.layer) {
      case lays::airport_lights: lights(T, A); break; case lays::world_papi: papi(T, A, F, port); break; case lays::world_rabbit: rabbit(T, A); break; case lays::world_beacon: beacon(T, A); break; case lays::world_sock: sock(T, A, F, port); break; case lays::airport_nameBoard: board(T, A, first ? NAME : NAME2); break;
      case lays::world_airfield_signs: flat(T, first ? FACES : FACES2, A.face, 0, false); break; case lays::airport_fence: flat(T, FENCE, A.chain, 0, false); break;
      case lays::world_radar: mine(building(T, A.radar, A.turns[0], A.turns[1], A.turns[2], 0)); F.at = {A.turns[0], A.turns[1], A.turns[2]}; break;
      case lays::world_airportLOD: F.area = areaOf(A); mine(building(T, A.near, 0, 0, 0, AS_NEAR)); for (int k = 0; k < A.nMore; k++) mine(building(T, A.more[k], 0, 0, 0, AS_NEAR)); mine(building(T, A.far, 0, 0, 0, AS_FAR)); break;
    } }
}
static void frame(Airside& T, const Now& f) {
  if (T.layer == lays::world_airportLOD && !T.F.park.on && T.A->planes.n) planes(T); float* B = T.bank(); for (int k = 0; k < T.looks.n; k++) row(T, T.looks.p[k], B + k * WORDS); float* F = B + T.skins.n * WORDS; for (int i = 0; i < T.items.n; i++) F[i] = 1; for (int i = 0; i < T.burning.n; i++) { const Burn& b = T.burning.p[i]; F[b.item] = B[b.skin * WORDS + 2] > 0; }
  T.frame(f); for (int k = 0; k < T.looks.n; k++) if (T.looks.p[k] == WALLS) T.S->wall[stood::tier(T)].sync(T, (const Wreck*)(uptr)T.of->wreck);
}
// the landside road (scene.h): the road network's tarmac, one ribbon
static void road(Ground& L, const airport::Airport& A) {
  const airport::Flat& F = A.road; const int n = F.pos.n / 3; int wide; const void* ix = Things::corners(n, wide); float* b = anew<float>(6); const Box B = round(F.pos.p, n); for (int e = 0; e < 3; e++) { b[e] = (float)(B.c[e] - B.h[e] + 1e-3); b[3 + e] = (float)(B.c[e] + B.h[e] - 1e-3); }
  const auto at = [](const void* p) { return (double)(uptr)p; }; ground::ownRoad(L, {(double)n, {at(F.pos.p), at(F.nor.p), at(F.uv.p), at(F.more.p), 0}, at(ix), (double)n, (double)(wide == 4), at(b), at(UNIT)});
}
}
// (tests: how wide a sign's words are; a picture as it is painted, o: its size)
EX(airWide) double airWide(const char* s) { return airport::wordsWide(s); }
EX(airPicture) u8* airPicture(const airport::Airport* A, int p, int plain, i32* o) { int w, h; airside::size(*A, p, w, h); o[0] = w; o[1] = h; return airside::texels(*A, p, plain != 0); }
}

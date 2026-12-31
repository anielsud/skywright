// The kinds of shops a city has (#876 step 4): what is written over each, its colours, what it puts out on the sidewalk. Which building has which, and where: the city's and the map's own records
// (tools/bake/shops.py, shops.mjs; cityFit.h FC_shop); by chance where they don't say. The boards' faces are tools/bake/pictures/signs.js's, in this order: a kind's are from..from + n - 1; the
// suite `signs` holds the two to each other.
#pragma once
namespace shops {
enum { NONE, DELI, GROCERY, RESTAURANT, CAFE, FAST, PHARMACY, LAUNDRY, BARBER, BEAUTY, BAR, LIQUOR, BANK, CLOTHES, HARDWARE, PHONES, FLOWERS, BOOKS, OTHER, NKIND };
enum { OUT_NOTHING, OUT_FRUIT, OUT_TABLES, OUT_FLOWERS, OUT_BOXES, OUT_POLE };
// from, n: its faces; awning: how many of a hundred have one; out: what it has outside, how many of a hundred; odds: of a thousand shops nobody knows, how many are this; awn: its awnings' colours (0xrrggbb, as light)
struct Kind { unsigned char from, n, awning, out, outs, odds; int awn[3]; };
static constexpr Kind KIND[NKIND] = {
  {0, 0, 0, 0, 0, 0, {0, 0, 0}},
  {0, 8, 90, OUT_FRUIT, 60, 150, {0xe8b81c, 0xb01c1c, 0x1f6a34}}, {8, 5, 80, OUT_FRUIT, 90, 35, {0x2a7a30, 0xb82020, 0x2a7a30}},
  {13, 15, 45, OUT_TABLES, 60, 180, {0x201c1c, 0x5a1420, 0x1c3a2a}}, {28, 7, 60, OUT_TABLES, 60, 90, {0x5a3a22, 0xe0d4ba, 0x2a6a68}}, {35, 8, 45, 0, 0, 100, {0xc02418, 0xe07818, 0x1f6a34}},
  {43, 4, 15, 0, 0, 40, {0x1c4fa0, 0xb81e1e, 0x1c4fa0}}, {47, 5, 35, 0, 0, 70, {0x2a6ac0, 0x2a6ac0, 0x3a98b8}}, {52, 3, 30, OUT_POLE, 100, 45, {0x1c2c5a, 0xa01818, 0x202020}}, {55, 5, 35, 0, 0, 80, {0xb84a80, 0x6a3a90, 0x202020}},
  {60, 2, 25, 0, 0, 40, {0x181818, 0x1c3a2a, 0x5a1420}}, {62, 3, 35, 0, 0, 25, {0x8a1420, 0x202020, 0x1f4a32}}, {65, 2, 0, 0, 0, 15, {0x1c2c5a, 0x1c2c5a, 0x1c2c5a}}, {67, 5, 15, 0, 0, 60, {0x202020, 0xd8d4c8, 0x202020}},
  {72, 2, 50, OUT_BOXES, 80, 20, {0xd86818, 0xb01c1c, 0xe8b81c}}, {74, 2, 15, 0, 0, 20, {0x1c4fa0, 0xe8b81c, 0x1c4fa0}}, {76, 1, 80, OUT_FLOWERS, 100, 10, {0x2a7a30, 0x2a7a30, 0xe0d4ba}}, {77, 1, 45, 0, 0, 10, {0x1f4a32, 0x1c2c5a, 0x5a1420}}, {78, 2, 10, 0, 0, 10, {0x5a6068, 0x1c4fa0, 0x5a6068}}};
// each face's ground, 0xrrggbb: the board round it is painted the same
static constexpr int GROUND[80] = {
  0xf0c020, 0xb81e1e, 0x1f6a34, 0xf0c020, 0xf4f0e4, 0xb81e1e, 0xf0c020, 0x1f6a34, 0x2a7a30, 0xc02020, 0xf4f0e4, 0x2a7a30, 0xe07818,
  0x1a1818, 0x5a1420, 0x1c3a2a, 0xf0e8d4, 0x1c2c5a, 0xa01818, 0x1a1818, 0x2a5a6a, 0xc8501c, 0x1a1818, 0x5a1420, 0xd8b048, 0x1c3a2a, 0xa01818, 0xf0e8d4,
  0x5a3a22, 0xf0e8d4, 0x2a6a68, 0xd8a8a0, 0x5a3a22, 0x1a1818, 0xf0e8d4, 0xc02418, 0x1f6a34, 0xf0c020, 0xc02418, 0xe07818, 0xf4f0e4, 0xc02418, 0xe07818,
  0xf8f8f4, 0x1c4fa0, 0xf8f8f4, 0xb81e1e, 0x2a6ac0, 0xf8f8f4, 0x3a98b8, 0x2a6ac0, 0x1f6a34, 0x1c2c5a, 0xa01818, 0xf4f0e4, 0xc85a90, 0x6a3a90, 0xf4e4ea, 0x1a1818, 0xc85a90,
  0x1a1818, 0x1c3a2a, 0x8a1420, 0x1a1818, 0x1f4a32, 0x1c2c5a, 0x4a5a64, 0x1a1818, 0xf4f0e8, 0x1a1818, 0xd8d4c8, 0x7a2a3a, 0xd86818, 0xb81e1e, 0x1c4fa0, 0xf0c020, 0x2a7a30, 0x1f4a32, 0xf4f0e8, 0x5a6068};
static constexpr int light1(int c) { const double x = c / 255.0; return (int)(255 * x * (x * (x * 0.305306011 + 0.682171111) + 0.012522878) + 0.5); }
static constexpr int light(int c) { return light1(c >> 16) << 16 | light1(c >> 8 & 255) << 8 | light1(c & 255); } // (0xrrggbb as the walls' tints are, linear)
static constexpr double part(double x) { const long long n = (long long)x; return x - n; }
// a kind by chance (h: 0..1); a kind's face for a shop's own number
static constexpr int any(double h) { int all = 0, k = 1; for (int i = 1; i < NKIND; i++) all += KIND[i].odds; int v = (int)(h * all); for (; k < OTHER && v >= KIND[k].odds; k++) v -= KIND[k].odds; return k; }
static constexpr int faceOf(int kind, double s) { return KIND[kind].from + (int)(part(s * 1047.29) * KIND[kind].n); }
// which neon (signs.js N_NEON) and which blade (N_BLADE) it has; -1: none such
static constexpr int neonOf(int kind, double s) { constexpr int B[8] = {1, 3, 6, 9, 13, 15, 18, 21}, L[2] = {4, 16}, F[4] = {2, 10, 14, 22}, R[4] = {5, 10, 17, 22}; const double p = part(s * 97.3), q = part(s * 791.9); return kind == BAR && p < 0.75 ? B[(int)(q * 8)] : kind == LIQUOR && p < 0.5 ? L[(int)(q * 2)] : kind == FAST && p < 0.2 ? F[(int)(q * 4)] : kind == RESTAURANT && p < 0.08 ? R[(int)(q * 4)] : -1; }
static constexpr int bladeOf(int kind, double s) { const double p = part(s * 31.7); const int two = part(s * 615.1) < 0.5 ? 0 : 12; const auto at = [&](double share, int i) { return p < share ? i + two : -1; };
  switch (kind) { case PHARMACY: return at(0.9, 3); case LAUNDRY: return at(0.4, 7); case BARBER: return p < 0.2 ? 12 : -1; case BEAUTY: return p < 0.35 ? 0 : -1; case BAR: return at(0.5, part(s * 57.1) < 0.5 ? 1 : 11); case DELI: return at(0.35, 2); case FAST: return at(0.3, 4); case CAFE: return at(0.3, 5); case RESTAURANT: return at(0.12, 8); case CLOTHES: return at(0.15, 9); case BOOKS: return at(0.8, 10); default: return -1; } }
}

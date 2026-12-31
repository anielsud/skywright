// The building walls' 72 cells (src/facades.js C names them), 8 x 9 of them in the stored pictures (assets/walls), as the wall programs know them: where a cell's window is (left, bottom,
// right, top, in shares of a bay; NO: it has none), how deep it lies and how deep the room behind it is (in bays), what it is (0 a home's, 1 a shop's, 2 stained glass, 3 a sign, 4 an office's; -1 none),
// how much of a metal the wall is. And the layers the lean walls have past those: a cell's own picture with a moulding or an awning on it, or a shop front's with another kind of shop behind its glass (facade_lean.mat SHOPS_).
#pragma once
namespace cells {
enum { CELLS = 72, ACROSS = 8, DOWN = CELLS / ACROSS, PROGRAMS = 256, MEANS = 3, EXTRA = 8, LAYERS = CELLS + EXTRA, FRAME = 40, RAIL_WOOD = 46, RAIL_IRON = 47 }; // (PROGRAMS: how many ways a wall is put together there can be, facades.js NFAC; MEANS: rows of the cells' average colours; the last three: with holes in them)
enum { ITS_OWN, BAND, CORNICE, AWNING, CLOTHES, CAFE, COUNTER }; struct Extra { int kind, cell; };
static const Extra EXTRAS[EXTRA] = {{CORNICE, 59}, {BAND, 59}, {BAND, 16}, {BAND, 0}, {AWNING, 34}, {CLOTHES, 34}, {CAFE, 34}, {COUNTER, 34}}; // (facades.js LEAN_VAR)
#define NO 2, 2, -1, -1, 0, 0, -1
static const float CELL[CELLS][8] = {
  {NO, 0}, {0.3203125f, 0.3046875f, 0.6796875f, 0.7890625f, 0.05f, 1.3f, 0, 0}, {0.3203125f, 0.3046875f, 0.6796875f, 0.7890625f, 0.05f, 1.3f, 0, 0}, {0.3203125f, 0.3046875f, 0.6796875f, 0.7890625f, 0.05f, 1.3f, 0, 0},
  {0.359375f, 0.546875f, 0.640625f, 0.734375f, 0.08f, 1, 0, 0}, {0.3046875f, 0.3671875f, 0.6953125f, 0.8203125f, 0.06f, 1.3f, 0, 0}, {NO, 0}, {0.3515625f, 0.3515625f, 0.6484375f, 0.7109375f, 0.12f, 1.3f, 0, 0},
  {0.359375f, 0.34375f, 0.640625f, 0.6875f, 0.13f, 1.3f, 0, 0}, {NO, 0}, {NO, 0}, {0.1953125f, 0.2421875f, 0.8046875f, 0.8359375f, 0.05f, 1.4f, 0, 0},
  {NO, 0}, {0, 0, 1, 0.875f, 0, 1.8f, 4, 0}, {0.1796875f, 0.1640625f, 0.8203125f, 0.9140625f, 0.06f, 1.5f, 0, 0}, {NO, 0},
  {NO, 0.6f}, {0.0625f, 0.703125f, 0.9375f, 0.84375f, 0.02f, 2.5f, 4, 0.6f}, {NO, 0}, {NO, 0},
  {NO, 0.6f}, {NO, 0}, {NO, 0}, {NO, 0},
  {NO, 0}, {NO, 0}, {0.34375f, 0.0625f, 0.65625f, 0.84375f, 0.08f, 1, 2, 0}, {NO, 0},
  {NO, 0}, {NO, 0}, {NO, 0}, {0.2578125f, 0.2734375f, 0.7421875f, 0.8046875f, 0.07f, 1.3f, 0, 0},
  {NO, 0}, {0.3359375f, 0.3046875f, 0.6640625f, 0.8046875f, 0.04f, 1.3f, 0, 0}, {0.0625f, 0.203125f, 0.9375f, 0.65625f, 0.04f, 1.8f, 1, 0}, {NO, 0},
  {NO, 0}, {NO, 0}, {NO, 0}, {0.34375f, 0.140625f, 0.65625f, 0.890625f, 0.05f, 1.4f, 0, 0},
  {NO, 0.4f}, {NO, 0.6f}, {0.3125f, 0.328125f, 0.6875f, 0.765625f, 0.12f, 1.2f, 0, 0}, {0.3828125f, 0.078125f, 0.6171875f, 0.640625f, 0.16f, 1.6f, 1, 0},
  {0.3203125f, 0.3671875f, 0.6796875f, 0.7890625f, 0.06f, 1.3f, 0, 0}, {0.3671875f, 0.3984375f, 0.6328125f, 0.7265625f, 0.14f, 1.2f, 0, 0}, {NO, 0}, {NO, 0},
  {0.3203125f, 0.3828125f, 0.6796875f, 0.7734375f, 0.1f, 1.3f, 0, 0}, {NO, 0}, {0.359375f, 0.296875f, 0.640625f, 0.703125f, 0.14f, 1.2f, 0, 0}, {0.5234375f, 0.3828125f, 0.8828125f, 0.7109375f, 0.05f, 1.3f, 0, 0},
  {0.3828125f, 0.578125f, 0.6171875f, 0.765625f, 0.14f, 1, 0, 0}, {NO, 0}, {NO, 0}, {NO, 0},
  {NO, 0}, {NO, 0}, {0.046875f, 0, 0.953125f, 0.640625f, 0.03f, 1.8f, 1, 0}, {NO, 0},
  {0.3359375f, 0.1953125f, 0.6640625f, 0.8828125f, 0.09f, 1.4f, 0, 0}, {0.34375f, 0.1953125f, 0.65625f, 0.8515625f, 0.1f, 1.3f, 0, 0}, {NO, 0}, {NO, 0},
  {0.1484375f, 0.3359375f, 0.8515625f, 0.8046875f, 0.05f, 1.4f, 0, 0}, {0.1328125f, 0.3359375f, 0.8671875f, 0.7890625f, 0.05f, 1.4f, 0, 0}, {0.2109375f, 0.1328125f, 0.7890625f, 0.8359375f, 0.12f, 1.6f, 0, 0}, {0.1171875f, 0.2421875f, 0.8828125f, 0.8203125f, 0.09f, 1.6f, 0, 0},
  {0, 0.28125f, 1, 0.734375f, 0, 1.8f, 4, 0}, {0, 0, 1, 0.8984375f, 0, 1.8f, 4, 0}, {0, 0, 1, 0.796875f, 0, 1.8f, 4, 0}, {0.03125f, 0.09375f, 0.96875f, 0.90625f, 0.05f, 1.5f, 0, 0}};
#undef NO
}

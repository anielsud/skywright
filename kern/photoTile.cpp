// A tile of a place's photograph made ready for the graphics chip, in a worker (src/nearPhotoWorker.js): its smaller levels, each a quarter of the one before, and every one of them as ETC1 blocks, which every
// chip that reads ETC2 reads (what a tablet's does). A block is two halves, an average colour each, and the table that fits its spread: about 37 dB, a 1024 x 1024 tile in some 25 ms on a tablet.
#include "mem.h"

namespace {
const int TB[8][2] = {{2, 8}, {5, 17}, {9, 29}, {13, 42}, {18, 60}, {24, 80}, {33, 106}, {47, 183}};
struct Half { int t; u32 bits; int err; };
inline int ab(int v) { return v < 0 ? -v : v; }
// half k (flip: the upper or lower, else the left or right) of the block at p, st bytes a row, round the colour c
void half(const u8* p, int st, int flip, int k, const int* c, Half& o) {
  int L[8], I[8], n = 0, most = 0; const int cy = 2 * c[0] + 5 * c[1] + c[2];
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { if ((flip ? y >> 1 : x >> 1) != k) continue; const u8* q = p + y * st + x * 4; const int d = 2 * q[0] + 5 * q[1] + q[2] - cy; L[n] = d; I[n++] = x * 4 + y; if (ab(d) > most) most = ab(d); }
  int best = 1 << 30, bt = 0, g = 0; while (g < 7 && TB[g][1] * 8 < most) g++;
  for (int t = g > 1 ? g - 2 : 0; t <= g; t++) { int e = 0; for (int i = 0; i < 8; i++) { const int a = ab(L[i]), s = ab(a - TB[t][0] * 8), l = ab(a - TB[t][1] * 8), m = s < l ? s : l; e += (m >> 3) * (m >> 3); } if (e < best) { best = e; bt = t; } }
  u32 b = 0; for (int i = 0; i < 8; i++) { if (ab(L[i]) * 2 > (TB[bt][0] + TB[bt][1]) * 8) b |= 1u << I[i]; if (L[i] < 0) b |= 1u << (I[i] + 16); } o = {bt, b, best};
}
void block(const u8* p, int st, u8* o) {
  Half H[2], B[2] = {}; int be = 1 << 30, bf = 0, bd = 0, C[2][3] = {};
  for (int f = 0; f < 2; f++) {
    int s[2][3] = {}; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { const u8* q = p + y * st + x * 4; const int k = f ? y >> 1 : x >> 1; for (int c = 0; c < 3; c++) s[k][c] += q[c]; }
    int q5[2][3], dif = 1, q[2][3], w[2][3]; for (int c = 0; c < 3; c++) { for (int k = 0; k < 2; k++) q5[k][c] = (s[k][c] * 31 + 1020) / 2040; const int d = q5[1][c] - q5[0][c]; if (d < -4 || d > 3) dif = 0; }
    for (int k = 0; k < 2; k++) for (int c = 0; c < 3; c++) { if (dif) { q[k][c] = q5[k][c]; w[k][c] = q[k][c] << 3 | q[k][c] >> 2; } else { q[k][c] = (s[k][c] * 15 + 1020) / 2040; w[k][c] = q[k][c] * 17; } }
    int e = 0; for (int k = 0; k < 2; k++) { half(p, st, f, k, w[k], H[k]); e += H[k].err; } if (e < be) { be = e; bf = f; bd = dif; for (int k = 0; k < 2; k++) { B[k] = H[k]; for (int c = 0; c < 3; c++) C[k][c] = q[k][c]; } }
  }
  for (int c = 0; c < 3; c++) o[c] = (u8)(bd ? C[0][c] << 3 | ((C[1][c] - C[0][c]) & 7) : C[0][c] << 4 | C[1][c]); o[3] = (u8)(B[0].t << 5 | B[1].t << 2 | bd << 1 | bf); const u32 b = B[0].bits | B[1].bits; o[4] = (u8)(b >> 24); o[5] = (u8)(b >> 16); o[6] = (u8)(b >> 8); o[7] = (u8)b;
}
}
// how many bytes the levels of an n x n picture take, n down to 4: as blocks, or (plain) as RGBA
EX(levelBytes) u32 levelBytes(int n, int plain) { u32 t = 0; for (; n >= 4; n /= 2) t += (u32)n * n * (plain ? 8 : 1) / 2; return t; }
// p: n x n RGBA, with room after it for its smaller levels (levelBytes plain); o: the blocks, or 0: the levels are wanted as they are
EX(levels) void levels(u8* p, int n, u8* o) {
  for (;; n /= 2) {
    if (o) for (int y = 0; y < n; y += 4) for (int x = 0; x < n; x += 4, o += 8) block(p + (y * n + x) * 4, n * 4, o); if (n <= 4) return;
    u8* s = p + n * n * 4; for (int y = 0; y < n; y += 2) for (int x = 0; x < n; x += 2) for (int c = 0; c < 4; c++) { const u8* q = p + (y * n + x) * 4 + c; *s++ = (u8)((q[0] + q[4] + q[n * 4] + q[n * 4 + 4] + 2) >> 2); } p += n * n * 4;
  }
}

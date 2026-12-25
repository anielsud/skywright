// Gzip unpacked in one go into its final buffer (src/gunzip.js; the browser's own DecompressionStream hands the page a 64 KB
// piece at a time, each copied twice more): deflate.h.
#include "deflate.h"

EX(room) u32 room() { return deflate::SPARE; }
// src: n bytes of gzip (and SPARE more of room); out: room for cap bytes and SPARE. The bytes made; -1: not whole gzip, or it's more than cap
EX(gunzip) i32 gunzip(const u8* src, u32 n, u8* out, u32 cap) {
  if (n < 18 || src[0] != 31 || src[1] != 139 || src[2] != 8) return -1;
  const u8 *p = src + 10, *end = src + n; const int f = src[3];
  if (f & 4) { p += 2 + (p[0] | p[1] << 8); if (p >= end) return -1; }
  for (int k = 8; k <= 16; k <<= 1) if (f & k) { while (p < end && *p) p++; p++; }
  if (f & 2) p += 2;
  if (p >= end) return -1;
  const i32 made = deflate::raw(p, end, out, cap); if (made < 0 || p + 8 > end) return -1;
  u32 is; __builtin_memcpy(&is, p + 4, 4); return is == (u32)made ? made : -1;
}

// A picture that is data (the streamed heights, src/geostream.js), out of its PNG with every value exact, which a browser's decoder
// doesn't promise and an app hasn't got: 8 bits a channel, grey or colour, with or without alpha, not interlaced, of the size asked for.
// Anything else, and anything damaged, is refused (false), never a trap.
#pragma once
#include "deflate.h"

static u32 pngWord(const u8* p) { return (u32)p[0] << 24 | (u32)p[1] << 16 | (u32)p[2] << 8 | p[3]; }
// file: n bytes; rgba: room for W x H x 4
static bool pngPixels(const u8* file, u32 n, u32 W, u32 H, u8* rgba) {
  static const u8 SIG[8] = {137, 80, 78, 71, 13, 10, 26, 10}; if (n < 8) return false; for (int i = 0; i < 8; i++) if (file[i] != SIG[i]) return false;
  u8* z = (u8*)halloc(n + deflate::SPARE); u32 nz = 0, ch = 0; bool end = false;
  for (u32 o = 8; o + 12 <= n;) { const u32 len = pngWord(file + o), type = pngWord(file + o + 4); if (len > n - o - 12) break; const u8* d = file + o + 8;
    if (type == 0x49484452) { if (len != 13 || pngWord(d) != W || pngWord(d + 4) != H || d[8] != 8 || d[10] || d[11] || d[12]) break; ch = d[9] == 0 ? 1 : d[9] == 2 ? 3 : d[9] == 4 ? 2 : d[9] == 6 ? 4 : 0; if (!ch) break; }
    else if (type == 0x49444154) { memcpy(z + nz, d, len); nz += len; }
    else if (type == 0x49454e44) { end = true; break; }
    o += 12 + len; }
  const u32 stride = W * ch, size = (stride + 1) * H; u8* raw = 0; bool ok = end && ch && nz >= 6 && (z[0] & 15) == 8 && !(z[1] & 32) && (z[0] * 256 + z[1]) % 31 == 0;
  if (ok) { memset(z + nz, 0, deflate::SPARE); raw = (u8*)halloc(size + deflate::SPARE); const u8* p = z + 2; ok = deflate::raw(p, z + nz, raw, size) == (i32)size && p + 4 <= z + nz;
    if (ok) { u32 a = 1, b = 0; for (u32 i = 0; i < size;) { const u32 e = i + 5000 < size ? i + 5000 : size; for (; i < e; i++) { a += raw[i]; b += a; } a %= 65521; b %= 65521; } ok = pngWord(p) == (b << 16 | a); } } /* (its adler-32: a damaged file) */
  u8* px = ok ? (u8*)halloc(stride * H) : 0; // (each row by its filter, from the bytes before it and the row above)
  for (u32 y = 0; ok && y < H; y++) { const u8 f = raw[y * (stride + 1)], *s = raw + y * (stride + 1) + 1; u8* q = px + y * stride; const u8* up = y ? q - stride : 0; if (f > 4) { ok = false; break; }
    for (u32 i = 0; i < stride; i++) { const int a = i >= ch ? q[i - ch] : 0, b = up ? up[i] : 0, c = up && i >= ch ? up[i - ch] : 0; int by = 0;
      if (f == 1) by = a; else if (f == 2) by = b; else if (f == 3) by = (a + b) >> 1; else if (f == 4) { const int v = a + b - c, pa = v > a ? v - a : a - v, pb = v > b ? v - b : b - v, pc = v > c ? v - c : c - v; by = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      q[i] = (u8)(s[i] + by); } }
  if (ok) for (u32 i = 0; i < W * H; i++) { const u8* s = px + i * ch; u8* o = rgba + i * 4; o[0] = s[0]; o[1] = s[ch > 2 ? 1 : 0]; o[2] = s[ch > 2 ? 2 : 0]; o[3] = ch == 2 ? s[1] : ch == 4 ? s[3] : 255; }
  hfree(px); hfree(raw); hfree(z); return ok;
}

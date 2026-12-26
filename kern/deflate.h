// Deflate unpacked in one go into its final buffer (kern/inflate.cpp: gzip; kern/png.h: zlib's). 64 bits of input in hand, a literal or a length found by
// one look in a table (codes past its bits: a second look), matches copied 16 bytes at a time. The buffers have room past their ends (SPARE), so the loop
// checks its bounds once a turn. What isn't deflate is an error, never a trap.
#pragma once
#include "mem.h"
#include "simd.h"
namespace deflate {
enum { LB = 11, DB = 9, SPARE = 320, LIT = 0x8000, SUB = 0x4000, END = 0x2000, BAD = 0x1000 }; // (an entry: value << 16 | flags | extra bits << 8 (4 bits: 0..13) | the code's bits)
static u32 LT[(1 << LB) + 288 * 16], DT[(1 << DB) + 32 * 64];
static const u16 LBASE[29] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258}; static const u8 LX[29] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0};
static const u16 DBASE[30] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577}; static const u8 DX[30] = {0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13};
static u8 PAT[16][16]; static bool ready = false; // (a match nearer than 16 bytes: its first d bytes over and over)

static inline u32 entry(int kind, int s) {
  if (kind == 2) return (u32)s << 16;
  if (kind == 1) return s < 30 ? (u32)DBASE[s] << 16 | DX[s] << 8 : BAD;
  return s < 256 ? (u32)s << 16 | LIT : s == 256 ? END : s < 286 ? (u32)LBASE[s - 257] << 16 | LX[s - 257] << 8 : BAD;
}
// a code's table from its lengths; false: not a code (over-full, or unfinished but for the lone distance code deflate allows)
static bool table(const u8* len, int n, u32* T, int tb, int kind) {
  int cnt[16] = {0}, mx = 0; u32 next[16], c = 0; for (int i = 0; i < n; i++) cnt[len[i]]++; cnt[0] = 0;
  for (int b = 1; b < 16; b++) { if (cnt[b]) mx = b; c = (c + cnt[b - 1]) << 1; next[b] = c; }
  int left = 1, used = 0; for (int b = 1; b < 16; b++) { left = left * 2 - cnt[b]; used += cnt[b]; if (left < 0) return false; }
  if (left && !(kind == 1 && used <= 1)) return false;
  const u32 N = 1u << tb; for (u32 i = 0; i < N; i++) T[i] = BAD; const int sb = mx - tb; u32 at = N;
  for (int s = 0; s < n; s++) { const int L = len[s]; if (!L) continue; const u32 r = __builtin_bitreverse32(next[L]++) >> (32 - L), e = entry(kind, s);
    if (L <= tb) for (u32 i = r; i < N; i += 1u << L) T[i] = e | L;
    else { u32& m = T[r & (N - 1)]; if (!(m & SUB)) { m = at << 16 | SUB | sb << 8 | tb; at += 1u << sb; } u32* S = T + (m >> 16); for (u32 i = r >> tb; i < 1u << sb; i += 1u << (L - tb)) S[i] = e | (L - tb); } }
  return true;
}
static inline u64 load(const u8* p) { u64 v; __builtin_memcpy(&v, p, 8); return v; }
// p: the first block (end: past the last byte; SPARE of room after it); out: room for cap bytes and SPARE. The bytes made, p left past the last block's; -1: not deflate, or more than cap
static i32 raw(const u8*& p, const u8* end, u8* out, u32 cap) {
  if (!ready) { for (int d = 1; d < 16; d++) for (int i = 0; i < 16; i++) PAT[d][i] = i % d; ready = true; }
  u64 b = 0; u32 h = 0; u8 *o = out, *oe = out + cap; // (b: the next h bits, and maybe more above them)
#define FILL { b |= load(p) << h; p += (63 - h) >> 3; h |= 56; }
#define TAKE(k) { b >>= (k); h -= (k); }
  for (bool last = false; !last;) {
    if (p > end) return -1; FILL last = b & 1; const int kind = (b >> 1) & 3; TAKE(3)
    if (kind == 3) return -1;
    if (kind == 0) { TAKE(h & 7) p -= h >> 3; b = 0; h = 0; const u32 L = p[0] | p[1] << 8; if (p + 4 > end || (L ^ 0xffff) != (u32)(p[2] | p[3] << 8)) return -1; p += 4; if (p + L > end || o + L > oe) return -1; memcpy(o, p, L); o += L; p += L; continue; }
    u8 len[320];
    if (kind == 1) { for (int i = 0; i < 288; i++) len[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8; table(len, 288, LT, LB, 0); for (int i = 0; i < 32; i++) len[i] = 5; table(len, 32, DT, DB, 1); }
    else {
      const int nl = (b & 31) + 257, nd = ((b >> 5) & 31) + 1, nc = ((b >> 10) & 15) + 4; TAKE(14) if (nl > 286 || nd > 30) return -1;
      static const u8 ORD[19] = {16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15}; u8 cl[19] = {0}; for (int i = 0; i < nc; i++) { if (h < 3) FILL cl[ORD[i]] = b & 7; TAKE(3) }
      if (!table(cl, 19, DT, 7, 2)) return -1;
      for (int i = 0; i < nl + nd;) { if (p > end + 8) return -1; FILL const u32 e = DT[b & 127]; if (e & BAD) return -1; TAKE(e & 255) const int s = e >> 16;
        if (s < 16) { len[i++] = s; continue; } int r, v = 0; if (s == 16) { if (!i) return -1; v = len[i - 1]; r = 3 + (b & 3); TAKE(2) } else if (s == 17) { r = 3 + (b & 7); TAKE(3) } else { r = 11 + (b & 127); TAKE(7) }
        if (i + r > nl + nd) return -1; while (r--) len[i++] = v; }
      if (!len[256] || !table(len, nl, LT, LB, 0) || !table(len + nl, nd, DT, DB, 1)) return -1;
    }
    for (;;) {
      if (p > end + 8 || o > oe) return -1;
      FILL u32 e = LT[b & ((1 << LB) - 1)];
      if (e & LIT) { TAKE(e & 255) *o++ = e >> 16; e = LT[b & ((1 << LB) - 1)];
        if (e & LIT) { TAKE(e & 255) *o++ = e >> 16; e = LT[b & ((1 << LB) - 1)];
          if (e & LIT) { TAKE(e & 255) *o++ = e >> 16; e = LT[b & ((1 << LB) - 1)]; if (e & LIT) { TAKE(e & 255) *o++ = e >> 16; continue; } } }
        FILL }
      if (e & SUB) { TAKE(LB) e = LT[(e >> 16) + (b & ((1u << (e >> 8 & 15)) - 1))]; if (e & LIT) { TAKE(e & 255) *o++ = e >> 16; continue; } }
      if (e & (END | BAD)) { if (e & BAD) return -1; TAKE(e & 255) break; }
      TAKE(e & 255) const u32 x = e >> 8 & 15, L = (e >> 16) + (b & ((1u << x) - 1)); TAKE(x)
      u32 d = DT[b & ((1 << DB) - 1)]; if (d & SUB) { TAKE(DB) d = DT[(d >> 16) + (b & ((1u << (d >> 8 & 15)) - 1))]; } if (d & BAD) return -1;
      TAKE(d & 255) const u32 y = d >> 8 & 15, D = (d >> 16) + (b & ((1u << y) - 1)); TAKE(y)
      if (D > (u32)(o - out)) return -1; const u8* q = o - D; u8 *w = o, *z = o + L; o = z;
      if (D >= 16) do { wasm_v128_store(w, wasm_v128_load(q)); w += 16; q += 16; } while (w < z);
      else { const v128_t v = wasm_i8x16_swizzle(wasm_v128_load(q), wasm_v128_load(PAT[D])); const u32 st = 16 - 16 % D; do { wasm_v128_store(w, v); w += st; } while (w < z); }
    }
  }
  p -= h >> 3; return o > oe ? -1 : (i32)(o - out);
#undef FILL
#undef TAKE
}
// src: n bytes of gzip (and SPARE more of room); out: room for cap bytes and SPARE. The bytes made; -1: not whole gzip, or it's more than cap
static i32 gzip(const u8* src, u32 n, u8* out, u32 cap) {
  if (n < 18 || src[0] != 31 || src[1] != 139 || src[2] != 8) return -1;
  const u8 *p = src + 10, *end = src + n; const int f = src[3];
  if (f & 4) { p += 2 + (p[0] | p[1] << 8); if (p >= end) return -1; }
  for (int k = 8; k <= 16; k <<= 1) if (f & k) { while (p < end && *p) p++; p++; }
  if (f & 2) p += 2;
  if (p >= end) return -1;
  const i32 made = raw(p, end, out, cap); if (made < 0 || p + 8 > end) return -1;
  u32 is; __builtin_memcpy(&is, p + 4, 4); return is == (u32)made ? made : -1;
}
}

// A stored file (.gz) opened: whole, or packed in pieces (tools/bake/pieces.mjs: their table in the first one's own header), each opened when something in it is first wanted.
// Checked before a byte of it is used: its length, and its CRC-32, so that a file cut short or changed is refused, never read wrong. The bytes given are this file's from then on
// (page: E.fileRoom(n), then put there).
#pragma once
#include "deflate.h"
struct Packed {
  static constexpr u32 ROOM = deflate::SPARE, MOST = 1u << 30;
  u8 *z = 0, *out = 0, *in = 0; u32 nz = 0, size = 0; const u32* T = 0; i32 n = 0, left = 0; u32 *at = 0, *zAt = 0; // (T: bytes packed, bytes, CRC a piece; in: which are in; at, zAt: where each starts)
  static u32 crc(const u8* p, u32 m) {
    static u32 C[8][256]; if (!C[0][1]) for (u32 i = 0; i < 256; i++) { u32 c = i; for (int k = 0; k < 8; k++) c = c & 1 ? c >> 1 ^ 0xedb88320u : c >> 1; C[0][i] = c; } if (!C[1][1]) for (u32 i = 0; i < 256; i++) for (int k = 1; k < 8; k++) C[k][i] = C[k - 1][i] >> 8 ^ C[0][C[k - 1][i] & 255];
    u32 c = ~0u; for (; m >= 8; m -= 8, p += 8) { u32 a, b; __builtin_memcpy(&a, p, 4); __builtin_memcpy(&b, p + 4, 4); a ^= c; c = C[7][a & 255] ^ C[6][a >> 8 & 255] ^ C[5][a >> 16 & 255] ^ C[4][a >> 24] ^ C[3][b & 255] ^ C[2][b >> 8 & 255] ^ C[1][b >> 16 & 255] ^ C[0][b >> 24]; }
    for (; m; m--) c = c >> 8 ^ C[0][(c ^ *p++) & 255]; return ~c;
  }
  static u32 word(const u8* p) { u32 v; __builtin_memcpy(&v, p, 4); return v; }
  // one gzip of m bytes at p into o, which has room for just what it says it holds
  static bool one(const u8* p, u32 m, u8* o, u32 want) { u8 keep[ROOM]; memcpy(keep, o + want, ROOM); const bool ok = m >= 18 && deflate::gzip(p, m, o, want) == (i32)want && crc(o, want) == word(p + m - 8); memcpy(o + want, keep, ROOM); return ok; } /* (the next piece may be in already: what the opening writes past its end put back) */
  void drop() { hfree(z); hfree(in); hfree(at); hfree(zAt); z = in = 0; at = zAt = 0; T = 0; }
  void free() { drop(); hfree(out); out = 0; size = 0; }
  u8* taken() { u8* o = out; out = 0; free(); return o; } // (the contents, the caller's now)
  // f: m bytes, this one's now. Whole: opened here; in pieces: when they're asked for. false: not such a file. clear: what isn't in yet reads as nothing (not: a big file's memory isn't touched till its pieces come: only for who asks, need, before each read). first: only its first piece is opened here, who asks opens the others itself (piece)
  bool open(u8* f, u32 m, bool clear = true, bool first = false) {
    free(); z = f; nz = m; if (m < 18 || f[0] != 31 || f[1] != 139 || f[2] != 8) { free(); return false; } memset(f + m, 0, ROOM);
    if (f[3] & 4 && f[12] == 'S' && f[13] == 'K') { const u32 l = f[14] | f[15] << 8; if (l < 12 || l % 12 || 16 + l > m) { free(); return false; } n = left = l / 12; at = (u32*)halloc((n + 1) * 4); zAt = (u32*)halloc((n + 1) * 4); in = (u8*)halloc(n); memset(in, 0, n); at[0] = zAt[0] = 0;
      for (int i = 0; i < n; i++) { const u32 a = word(f + 16 + i * 12), b = word(f + 20 + i * 12); if (a > m - zAt[i] || b > MOST - at[i] || b / 1040 > a) { free(); return false; } zAt[i + 1] = zAt[i] + a; at[i + 1] = at[i] + b; } if (zAt[n] != m) { free(); return false; }
      size = at[first ? 1 : n]; out = (u8*)halloc(size + ROOM); if (clear) memset(out, 0, size); memset(out + size, 0, ROOM); return true; }
    size = word(f + m - 4); if (size > MOST || size / 1040 > m) { free(); return false; } out = (u8*)halloc(size + ROOM); if (!one(z, nz, out, size)) { free(); return false; } drop(); left = 0; n = 0; return true;
  }
  // bytes a up to b are in from now on; false: past its end, or a piece is broken
  bool need(u32 a, u32 b) {
    if (b > size || a > b || !out) return false; if (!left || a == b) return true; int i = 0, h = n - 1; while (i < h) { const int m = (i + h + 1) >> 1; if (at[m] <= a) i = m; else h = m - 1; }
    for (; i < n && at[i] < b; i++) if (!in[i]) { const u32 m = zAt[i + 1] - zAt[i], want = at[i + 1] - at[i]; if (!one(z + zAt[i], m, out + at[i], want)) return false; in[i] = 1; if (!--left) { drop(); return true; } }
    return true;
  }
  // piece i into o (at[i + 1] - at[i] bytes, and ROOM); false: broken
  bool piece(int i, u8* o) const { return one(z + zAt[i], zAt[i + 1] - zAt[i], o, at[i + 1] - at[i]); }
  bool all() { return need(0, size); }
  // where the piece byte a is in ends (all of it in: the file's end)
  u32 endOf(u32 a) const { if (!at) return size; int i = 0, h = n - 1; while (i < h) { const int m = (i + h + 1) >> 1; if (at[m] <= a) i = m; else h = m - 1; } return at[i + 1]; }
};
EX(fileRoom) void* fileRoom(u32 n) { return n > Packed::MOST ? 0 : halloc(n + Packed::ROOM); }

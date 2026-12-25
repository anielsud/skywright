// meshoptimizer's vertex and index decoding (Arseny Kapoulkine, MIT: meshopt_LICENSE.md), the plain-loop ones, for packs made
// by meshopt_encodeVertexBuffer version 0 and meshopt_encodeIndexBuffer versions 0 and 1. A broken pack is told (false) and
// never read or written past its end.
#pragma once
#include "mem.h"
namespace mopt {
static const u8* group(const u8* d, u8* o, int b) {
  if (b == 0) { memset(o, 0, 16); return d; } if (b == 3) { memcpy(o, d, 16); return d + 16; }
  const int w = 1 << b, each = 8 / w, top = (1 << w) - 1; const u8* v = d + 2 * w;
  for (int k = 0; k < 2 * w; k++) { u32 y = d[k]; for (int q = 0; q < each; q++) { const int e = (y >> (8 - w)) & top; y <<= w; *o++ = e == top ? *v++ : (u8)e; } }
  return v;
}
// n records of `size` bytes (16 at most here)
static bool vertices(u8* out, u32 n, u32 size, const u8* d, u32 bytes) {
  const u8* end = d + bytes; if (size > 16 || bytes < 1 + 32 || *d++ != 0xa0) return false; u8 last[16]; memcpy(last, end - size, size); u32 blk = (8192 / size) & ~15u; if (blk > 256) blk = 256;
  for (u32 at = 0; at < n; at += blk) {
    const u32 m = n - at < blk ? n - at : blk, al = (m + 15) & ~15u; u8 B[256];
    for (u32 k = 0; k < size; k++) {
      const u8* h = d; const u32 hs = (al / 16 + 3) / 4; if ((u32)(end - d) < hs) return false; d += hs;
      for (u32 i = 0; i < al; i += 16) { if (end - d < 24) return false; d = group(d, B + i, (h[i / 64] >> (i / 16 % 4 * 2)) & 3); }
      u8 p = last[k], *o = out + at * size + k; for (u32 i = 0; i < m; i++, o += size) { const u8 z = B[i]; p = (u8)((-(z & 1) ^ (z >> 1)) + p); *o = p; } last[k] = p;
    }
  }
  return end - d == 32;
}
static bool indices(u32* out, u32 n, u32 verts, const u8* b, u32 bytes) {
  if (n % 3 || bytes < 1 + n / 3 + 16 || (b[0] & 0xf0) != 0xe0 || (b[0] & 15) > 1) return false;
  u32 E[16][2], V[16], eo = 0, vo = 0, next = 0, last = 0; memset(E, 0, sizeof E); memset(V, 0, sizeof V); const int most = (b[0] & 15) ? 13 : 15; const u8 *code = b + 1, *d = code + n / 3, *end = b + bytes - 16;
  auto edge = [&](u32 x, u32 y) { E[eo][0] = x; E[eo][1] = y; eo = (eo + 1) & 15; }; auto vert = [&](u32 x, bool on) { V[vo] = x; vo = (vo + on) & 15; };
  auto far = [&]() { u32 r = 0, s = 0; for (int k = 0; k < 5; k++) { const u8 c = *d++; r |= (u32)(c & 127) << s; s += 7; if (c < 128) break; } return last += (r >> 1) ^ -(r & 1); };
  for (u32 i = 0; i < n; i += 3) {
    if (d > end) return false; const u32 t = *code++; u32 x, y, z;
    if (t < 0xf0) {
      const u32 fe = t >> 4, f = t & 15; x = E[(eo - 1 - fe) & 15][0]; y = E[(eo - 1 - fe) & 15][1];
      if ((int)f < most) { z = f ? V[(vo - 1 - f) & 15] : next++; vert(z, !f); } else { z = f != 15 ? last += (int)f - (int)(f ^ 3) : far(); vert(z, true); }
      edge(z, y); edge(x, z);
    } else {
      const bool tab = t < 0xfe; const u32 a = tab ? end[t & 15] : *d++, fb = a >> 4, fc = a & 15; if (!tab && !a) next = 0; const bool xf = t == 0xff;
      x = xf ? 0 : next++; y = fb ? V[(vo - fb) & 15] : next++; z = fc ? V[(vo - fc) & 15] : next++;
      if (xf) x = far(); if (!tab && fb == 15) y = far(); if (!tab && fc == 15) z = far();
      vert(x, true); vert(y, !fb || (!tab && fb == 15)); vert(z, !fc || (!tab && fc == 15)); edge(y, x); edge(z, y); edge(x, z);
    }
    if (x >= verts || y >= verts || z >= verts) return false; out[i] = x; out[i + 1] = y; out[i + 2] = z;
  }
  return d == end;
}
}

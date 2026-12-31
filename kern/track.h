// A city's race circuit as it is stored (track.bin.gz, tools/bake/racetrack.py skin): a square's part after another, each the corners of its road, dirt and gravel, which lie exactly on the squares'
// own near triangles (squares.h), then its kerbs and what is painted. Drawn over the squares near by (sheets.h), as gfx/materials/track_low.mat says.
//   'SKT1', u32 how many parts; a part: Part, then for each corner 4 u16 (x + 10 m, y over lo, z + 10 m: cm in the square), 4 i8, 4 i16, 4 u8 (track_low.mat VERTEX ATTRIBUTES), then its corners' numbers, u16, filled up to a whole word
//   then u32 how many floodlights stand round it; a light: 5 f32, its foot x, y, z, which way across it is (x, z), its lamps to the left of that (raceway.h)
//   and last its laps, WAYS of them (full, short, rallycross): u32 how many points, f32 how long, f32 half the road's width, then the points along the middle of the road, evenly from the start line round to it again: 3 f32 (laps.h)
#pragma once
#include "packed.h"
struct Track {
  struct Part { i16 a, c; i32 nv, n0, n1, z, lo, hi; }; // (n0: how many numbers are of what lies flat, n1: of what stands on it; lo, hi: cm over the sea)
  struct Light { float x, y, z, ax, az; }; struct Point { float x, y, z; }; struct Way { i32 n; float length, half; const Point* p; }; static constexpr int WAYS = 3; u8* b; u32* at; i32 n, nLight; bool on; const Light* light; Way way[WAYS];
  void free() { hfree(b); hfree(at); memset((void*)this, 0, sizeof *this); }
  static u32 bytes(const Part& p) { return (u32)p.nv * 24 + (((u32)(p.n0 + p.n1) * 2 + 3) & ~3u); }
  const Part& part(int k) const { return *(const Part*)(b + at[k]); }
  bool open(u8* f, u32 m) {
    free(); Packed p; if (!p.open(f, m) || !p.all() || p.size < 8) { p.free(); return false; } const u32 size = p.size; b = p.taken(); n = (i32)Packed::word(b + 4); if (Packed::word(b) != 0x31544b53 /* SKT1 */ || n < 0 || n > 4096) { free(); return false; }
    at = (u32*)halloc(((u32)n + 1) * 4); u32 q = 8; for (int k = 0; k < n; k++) { at[k] = q; if (size - q < sizeof(Part)) { free(); return false; } const Part& r = part(k); if (r.nv < 3 || r.nv > 65535 || r.n0 < 0 || r.n1 < 0 || r.n0 > 1 << 22 || r.n1 > 1 << 22 || (r.n0 + r.n1) % 3 || size - q - sizeof(Part) < bytes(r)) { free(); return false; }
      const u16* i = (const u16*)(b + q + sizeof(Part) + (u32)r.nv * 24); for (int j = 0; j < r.n0 + r.n1; j++) if (i[j] >= r.nv) { free(); return false; } q += (u32)sizeof(Part) + bytes(r); }
    nLight = size - q >= 4 ? (i32)Packed::word(b + q) : -1; if (nLight < 0 || nLight > 1000 || size - q < 4 + (u32)nLight * sizeof(Light)) { free(); return false; } light = (const Light*)(b + q + 4); q += 4 + (u32)nLight * (u32)sizeof(Light);
    for (Way& w : way) { if (size - q < 12) { free(); return false; } memcpy(&w, b + q, 12); q += 12; if (w.n < 2 || w.n > 5000 || !(w.length > 100) || !(w.half > 1) || size - q < (u32)w.n * sizeof(Point)) { free(); return false; } w.p = (const Point*)(b + q); q += (u32)w.n * (u32)sizeof(Point); } if (q != size) { free(); return false; } return on = true;
  }
};

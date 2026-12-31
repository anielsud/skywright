// A city's streets as their lamps light them, from far off (lamps.bin.gz, tools/bake/lamps.py says how): a picture from above, each pixel how much of it is street, that the ground and the far city
// past the squares' reach are lit by at night (far_city_low.mat, terrain_low.mat TERRAIN_LAMPS). Kept packed, and opened a piece a frame into the renderer's own (stage.h pic::streets: there only while the
// lamps are on); until all of it is in, nothing is lit by it.
#pragma once
#include "packed.h"
struct Lamps {
  enum { W = 2560, H = 3712, ROWS = 128, PIECES = H / ROWS, HEAD = 24 }; // (the picture; a piece's rows; the first piece is the file's head)
  Packed f; double x0, z0, m; bool on; // (where its corner is, metres a pixel)
  void free() { f.free(); on = false; }
  bool open(u8* z, u32 n) {
    free(); if (!f.open(z, n, false, true) || f.n != PIECES + 1 || f.at[1] != HEAD || !f.need(0, HEAD) || f.at[f.n] != HEAD + (u32)W * H) { free(); return false; } const u8* h = f.out;
    if (Packed::word(h) != 0x314e4b53 /* SKN1 */ || Packed::word(h + 16) != W || Packed::word(h + 20) != H) { free(); return false; } x0 = (i32)Packed::word(h + 4); z0 = (i32)Packed::word(h + 8); m = Packed::word(h + 12); return on = m > 0;
  }
  // rows k * ROWS on, 0 .. 252 a pixel, the caller's to give back; 0: broken
  u8* rows(int k) const { if (f.at[k + 2] - f.at[k + 1] != (u32)W * ROWS) return 0; u8* o = (u8*)halloc(W * ROWS + Packed::ROOM); memset(o + W * ROWS, 0, Packed::ROOM); if (!f.piece(k + 1, o)) { hfree(o); return 0; } u8 v = 0; for (int i = 0; i < W * ROWS; i++) { v = (u8)(v + o[i]); o[i] = (u8)(v << 2); } return o; }
};

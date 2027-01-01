// A place's houses as they were surveyed (homes.bin.gz, tools/realworld/swisshomes.py): the outline of every roof and every wall, by the footprint of the map they stand on (placeData.h Houses).
// chalets.h builds them; the footprints that aren't among them are built as the map tells of them (village.h).
//   'SKH1', u32 houses, u32 faces, u32 corners; the houses, by footprint; the faces, a house's roofs, its walls, its garden's edge if it has one; the corners' x, all of them, then y, then z, in 2 cm from the house's middle and ground
#pragma once
#include "packed.h"
namespace game {
struct RealHomes {
  struct House { u32 of; float x, z, y; u32 first; u16 roofs, walls; u8 rgb[4]; bool yard() const { return rgb[3] & 1; } int one() const { return rgb[3] >> 1; } }; struct Face { u8 n, wall; u16 low; }; static_assert(sizeof(House) == 28 && sizeof(Face) == 4); // (y: the ground there by the survey; rgb: the roof's colour from the air, and bit 0 whether a garden's edge comes after its walls, the rest what it shares with the other parts of its building, if it is one of several: yard(), one(), swisshomes.py together)
  u8* b; const House* H; const Face* F; const i16* C; u32* at; u32 n, nf, nc; bool on; // (at: each face's first corner)
  void free() { hfree(b); hfree(at); memset((void*)this, 0, sizeof *this); }
  bool open(u8* f, u32 size) {
    free(); Packed p; if (!p.open(f, size) || !p.all() || p.size < 16) { p.free(); return false; } const u32 z = p.size; b = p.taken(); n = Packed::word(b + 4); nf = Packed::word(b + 8); nc = Packed::word(b + 12);
    if (Packed::word(b) != 0x31484b53 /* SKH1 */ || n > 1u << 20 || nf > 1u << 24 || nc > 1u << 26 || 16ull + n * 28ull + nf * 4ull + nc * 6ull != z) { free(); return false; }
    H = (const House*)(b + 16); F = (const Face*)(H + n); C = (const i16*)(F + nf); at = (u32*)halloc((nf + 1) * 4ull); at[0] = 0; for (u32 k = 0; k < nf; k++) at[k + 1] = at[k] + F[k].n;
    u32 q = 0; bool ok = at[nf] == nc; for (u32 k = 0; k < n && ok; k++) { ok = H[k].first == q && (!k || H[k].of > H[k - 1].of); q += H[k].roofs + H[k].walls + H[k].yard(); } for (u32 k = 0; k < nf && ok; k++) ok = F[k].n >= 3; if (!ok || q != nf) { free(); return false; }
    return on = true;
  }
  // the part of its building whose ground all of it goes by (the lowest), for one that is a part
  const House& low(const House& h) const { const u32 k = F[h.first].low | (u32)F[h.first + 1].low << 16; return h.one() && k < n ? H[k] : h; }
  const House* of(u32 src) const { u32 a = 0, e = n; while (a < e) { const u32 m = (a + e) >> 1; if (H[m].of < src) a = m + 1; else e = m; } return a < n && H[a].of == src ? H + a : 0; }
};
}

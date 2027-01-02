// A World's water, kept from its making (place.h water) for as long as the World is: what the sea is drawn from (waters.h Sea)
#pragma once
namespace game {
// its colours, where it is deep, shallow and over sand: the place's own (places.h), else a desert's or a mountain valley's; how much foam at the shore, how much coral (less made up where the depths are real). The
// making's arrays (the depths, the shore) are the water's own from here on
void Making::seas() {
  const auto& at = data->spot; const bool isle = seaIsle(); const i32 own = at.wet[0], *c = at.wet; static const i32 ISLES[3] = {0x05324a, 0x19b5b0, 0xe9dcb0}, DRY[3] = {0x163c38, 0x3d7a68, 0x9a7a52}, HILLS[3] = {0x0b2a35, 0x2f6f6a, 0x6b6a55}; if (own < 0) c = isle ? ISLES : at.desert ? DRY : HILLS; for (int k = 0; k < 3; k++) wet[k] = c[k];
  WaterBed* b = bed ? bed : (WaterBed*)halloc(sizeof(WaterBed)); *b = {half, st, (double)R, {}, {}, {}, isle ? 1 : data->spot.water > 50 ? 0.15 : 0.6 /* (no surf on a lake or a river among mountains: a wide white strip lay along the quays, #1069) */, at.reef == at.reef ? at.reef : isle ? 1. : 0., depth, shoreP.p, shoreI.p, shoreP.n / 3, shoreI.n}; bed = b; double* const to[3] = {b->deep, b->shallow, b->sand}; for (int k = 0; k < 3; k++) { const V3 v = hexOf((u32)wet[k]); memcpy(to[k], &v.x, 24); }
  depth = 0; shoreP.p = 0; shoreI.p = 0; shoreP.n = shoreP.c = shoreI.n = shoreI.c = 0;
}
bool Making::seaIsle() const { const char* a = data->id, *b = "islands"; while (*a && *a == *b) a++, b++; return *a == *b; }
}
// it, then its three colours (0xrrggbb) and whether there is a shore
EX(plSea) const double* plSea() { static double o[5]; const game::Making& m = game::theMaking(); o[0] = (double)(uptr)m.bed; for (int k = 0; k < 3; k++) o[k + 1] = m.wet[k]; o[4] = m.bed && m.bed->ni ? 1 : 0; return o; }

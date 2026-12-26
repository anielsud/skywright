// A World's water, kept from its making (place.h water) for as long as the World is: what the sea is drawn from (waters.h Sea)
#pragma once
namespace game {
// the colours (sRGB, 0xrrggbb) where it is deep, shallow and over sand; how much foam at the shore, how much coral. The making's arrays are the water's own from here on. -> it; made once
EX(plWater) WaterBed* plWater(double deep, double shallow, double sand, double foam, double reef) {
  Making& m = theMaking(); WaterBed* b = (WaterBed*)halloc(sizeof(WaterBed)); const V3 c[3] = {hexOf((u32)deep), hexOf((u32)shallow), hexOf((u32)sand)}; *b = {m.half, m.st, (double)m.R, {}, {}, {}, foam, reef, m.waves, m.depth, m.shoreP.p, m.shoreI.p, m.shoreP.n / 3, m.shoreI.n};
  memcpy(b->deep, &c[0].x, 24); memcpy(b->shallow, &c[1].x, 24); memcpy(b->sand, &c[2].x, 24); m.waves = 0; m.depth = 0; m.shoreP.p = 0; m.shoreI.p = 0; m.shoreP.n = m.shoreP.c = m.shoreI.n = m.shoreI.c = 0; return b;
}
}

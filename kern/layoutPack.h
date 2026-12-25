// What layout.cpp's job made, of it what is drawn, as one block (chunkBlock.h): copied once, from where it lies to the message (roadWork.js blockOut). From OUT alone, so that the same job done in
// JavaScript is packed here too (layoutK.js blockOf). x0, z0, size: the chunk's corner and side
// in: build.cpp
#pragma once
#include "chunkBlock.h"
// a slot's pieces (11 numbers each) as squares
static int squares(int to, int slot) { const int n = (int)OUT[slot * 2 + 1] / 11; const double* d = (const double*)OUT[slot * 2]; Square* q = anew<Square>(n + 1); for (int i = 0; i < n; i++, d += 11) { q[i] = {(i32)d[0], (i32)d[1], {}, (i32)d[2], (i32)d[3]}; for (int e = 0; e < 6; e++) q[i].b[e] = (float)d[4 + e]; } packAdd(to, q, n, sizeof(Square)); return n; }
EX(layoutPack) const void* layoutPack(double x0, double z0, double size) {
  i32* info = azero<i32>(8); const double* boxes = (const double*)OUT[24]; const i32* C = (const i32*)OUT[20]; auto many = [](int s) { return (int)OUT[s * 2 + 1]; };
  auto add = [&](int to, int s, int z) { packAdd(to, (const void*)OUT[s * 2], many(s), z); }; auto index = [&](int to, int s, int nv) { const bool wide = nv > 65536; add(to, s, wide ? 4 : 2); return (i32)wide; }; // (chunk.h putIx's rule)
  auto box = [&](int to, int s) { float* b = anew<float>(6); for (int e = 0; e < 6; e++) b[e] = (float)boxes[s * 6 + e]; packAdd(to, b, 6, 4); };
  packOpen(CB_SLOTS); packAdd(CB_INFO, info, 8, 4);
  if (many(25)) { add(CB_POS, 20, 4); add(CB_NRM, 21, 4); add(CB_ANG, 22, 4); add(CB_IX, 23, 4); packAdd(CB_GROUPS, (const void*)OUT[50], many(25) / 4, sizeof(Group)); squares(CB_SQUARES, 24); box(CB_BOX, 20); }
  for (int q = 0; q < 3; q++) {
    const int s = 40 + q * 8, to = CB_PARTS + q * CB_PART; if (!many(s + 6)) continue; const i32* c = C + q * 8; i32* I = azero<i32>(8); memcpy(I, c, 16); I[4] = c[2] + c[3] > 0; for (int k = 0; k < 5; k++) add(to + k, s + k, 4);
    I[5] = index(to + PT_IX, s + 6, c[5]); squares(to + PT_SQUARES, s + 7); box(to + PT_BOX, s); if (!q) { I[6] = C[56]; I[7] = C[57]; packAdd(to + PT_TABLE, (const void*)OUT[76], I[6] * I[7] * 4, 4); } packAdd(to + PT_INFO, I, 8, 4);
  }
  if (many(26)) { add(CB_WATER, 26, 4); add(CB_WATER + 1, 27, 4); info[IN_WATER] = index(CB_WATER + 2, 28, many(27)); }
  const float *P = (const float*)OUT[0], *N = (const float*)OUT[4]; const int nv = many(0) / 3;
  for (int side = 0; side < 4; side++) { const int a = side < 2 ? 0 : 2; const double at = (a ? z0 : x0) + (side & 1 ? size : 0); Vec<Brink> L; for (int k = 0; k < nv; k++) if ((double)P[k * 3 + a] == at) L.push({P[k * 3 + 2 - a], P[k * 3 + 1], {N[k * 3], N[k * 3 + 1], N[k * 3 + 2]}}); msort(L.p, L.n, [](const Brink& a, const Brink& b) { return a.along < b.along; }); packAdd(CB_SIDES + side, L.p, L.n, sizeof(Brink)); }
  info[IN_KEPT] = (PK.bytes + 15) & ~15;
  if (many(30)) { for (int k = 0; k < 3; k++) add(CB_WALL + k, 30 + k, 4); info[IN_WALL] = index(CB_WALL + 3, 33, many(30) / 3); }
  static const u8 KIND[5] = {4, 2, 3, 1, 0}; for (int q = 0; q < 5; q++) { const int s = 64 + KIND[q] * 3, to = CB_RAILS + q * 3; if (!many(s)) continue; add(to, s, 4); add(to + 1, s + 1, 4); info[IN_RAILS + q] = index(to + 2, s + 2, many(s) / 3); } // (lining.h's order, of OUT's: steel, sleepers, deck, tube, bed)
  add(CB_PIERS, 79, 8); return &PK;
}

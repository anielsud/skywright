// What New York's buildings are built of: chosen here, for the city near by (cityBuild.h) and the far one (tools/bake/farcity.mjs). A change here: bake the far city again (tools/bake/farcityKey.mjs has this file in its key).
#pragma once
struct St { int cell, col; double bay, fl; bool glass, ground, prewar, cornice, row, kiosk, shops; int roof, rcell, rcol; };
enum { RF_flat, RF_gable, RF_hip, RF_skillion, RF_pyramid, RF_dome };
// ---- which walls a building has (#876): by how big it is, what it's for and when it went up, by chance among what New York built then; what the map says it is made of, or tools/bake/looks.mjs
// of a famous one, goes before. (The far city's colours ask here too: tools/bake/farcity.mjs, through cityWall)
// a letter a wall, twenty of them a line, each one time in twenty. By decade: not known, before 1900, to 1930, to 1950, to 1970, to 1990, to 2010, since
struct Made { char of; int cell, pal; double bay, fl; bool glass, brick; };
static const Made MADE[] = {{'B', C_BRICK_WIN, P_brick, 2.8, 3.3, false, true}, {'N', C_BROWN_WIN, P_brown, 2.4, 3.4}, {'L', C_LIME_WIN, P_lime, 2.6, 3.5}, {'A', C_APT, P_concrete, 3, 3.2}, {'T', C_WIN_TALL, P_concrete, 3, 3.4}, {'G', C_GLASS, P_glass, 6, 4, true},
  {'W', C_WHITE_WIN, P_white, 3.4, 2.9}, {'P', C_POST_WIN, P_post, 3.4, 2.9, false, true}, {'I', C_IRON_WIN, P_iron, 2.6, 4.2}, {'F', C_LOFT_WIN, P_brick, 3.6, 3.7, false, true}, {'R', C_RIBBON, P_ribbon, 6, 3.8}, {'S', C_SLEEK, P_sleek, 3, 3.9, true}, {'Z', C_BRONZE, P_bronze, 4.5, 3.9, true}, {'D', C_SLAB, P_slab, 5, 3.1}};
enum { M_ROW, M_MID, M_FLATS, M_OFFICES };
static const char* const MIX[4][8] = {
  {"NNNNNNNBBBBBBBBBBBBB", "NNNNNNNNNBBBBBBBBBBB", "NNNNBBBBBBBBBBBBBBLL", "NBBBBBBBBBBBBBBPPPPP", "PPPPPPPPPPPPPPPPWWBB", "PPPPPPPPPPPPPPPPPPBB", "PPPPPPPPPPPPPPBBBBDD", "PPPPPPPPPBBBBDDDDDSS"},
  {"BBBBBBBBBBLLLLPPPFFA", "BBBBBBBBBBBBBLLLFFFF", "BBBBBBBBBBLLLLLFFFFF", "BBBBBBBBBLLLFFFPPPPP", "PPPPPPPPPPWWWWRRAABB", "PPPPPPPPPPPPPRRAABBZ", "PPPPPPPPPDDDDSSRABBB", "DDDDDDDSSSSPPPPPRBBB"},
  {"BBBBBLLLLPPPWWDDAGGR", "BBBBBBBBBBLLLLLLLLFF", "BBBBBBBBBBLLLLLLLLFF", "BBBBBBBBBBLLLLLLLPPP", "WWWWWWWWPPPPPPPPPAAA", "PPPPPPPPPPPDDDDAAAWZ", "PPPPPPPDDDDDDSSSGGGG", "DDDDDDDDSSSSSSSSPPGG"},
  {"BBBLLLLLGGGGGSSRRZZA", "LLLLLLLLLBBBBBFFFFFF", "LLLLLLLLLBBBBBFFFFFF", "LLLLLLLLLLBBBBBBFFRR", "RRRRRRZZZZZZGGGGLLLT", "ZZZZZZZGGGGGGRRRRSST", "GGGGGGGGSSSSSSSZZZRR", "SSSSSSSSSSSSSSGGGGDD"}};
static const Made& madeOf(char c) { for (const Made& m : MADE) if (m.of == c) return m; return MADE[0]; }
static St wallsOf(const Whole& b, bool tall, bool dense, double hseed) {
  const double hb = hash(b.o, 7), h3_ = hash(b.o, 13); const int date = (b.flags >> 8) & 7, told = (b.flags >> 11) & 15; const bool gT = b.flags & 4, bT = b.flags & 8, sT = b.flags & 16, cT = b.flags & 32, mT = b.flags & 64, old = date <= 3; St st = St(); st.rcell = -1;
  const int c5 = ((((b.col >> 11) & 31) * 255 / 31) << 16) | ((((b.col >> 5) & 63) * 255 / 63) << 8) | ((b.col & 31) * 255 / 31); auto set = [&](int cell, int col, double bay, double fl) { st.cell = cell; st.col = col; st.bay = bay; st.fl = fl; }; bool brick = false;
  auto made = [&](char c) { const Made& m = madeOf(c); set(m.cell, pick(m.pal, hseed), m.bay, m.fl); st.glass = m.glass; brick = m.brick; }; const bool big = b.top >= 25 || tall;
  if (!told && b.kind == 3) made('L');
  else if (!told && !big && b.kind == 4) { if (hb < 0.45) { set(C_BRICK, pick(P_brick, hseed), 3, 4); brick = true; } else if (hb < 0.8) set(C_CONCRETE, pick(P_concrete, hseed), 3, 4); else set(C_METAL, 0xc8ccd0, 3, 4); }
  else if (!told && !big && b.kind == 2) set(C_GARAGE, pick(P_concrete, hseed), 3, 3);
  else if (!told && !big && (b.kind == 0 || b.kind == 7) && !dense && b.A < 200 && b.top < 11.5 && hb < 0.55 && !bT) { set(C_CLAP_WIN, pick(P_siding, hseed), 3, 3); st.roof = h3_ < 0.65 ? RF_gable : RF_hip; st.rcell = h3_ < 0.3 ? C_SHINGLE : C_SLATE; st.rcol = pick(P_roofs, h3_); }
  else {
    const bool row = !big && b.A < 220 && b.top < 20, office = b.kind == 5 || b.kind == 6 || (b.kind != 1 && h3_ < (b.top > 150 ? 0.75 : b.top > 90 ? 0.5 : 0.25));
    char c = told ? MADE[told - 1].of : MIX[row ? M_ROW : !big ? M_MID : office ? M_OFFICES : M_FLATS][date][(int)flo(hb * 20)];
    if (!told) { const Made& m = madeOf(c); if (gT || mT) { if (!m.glass) c = date >= 6 ? 'S' : date >= 4 && h3_ < 0.5 ? 'Z' : 'G'; } else if (bT) { if (!m.brick) c = old ? 'B' : 'P'; } else if (sT) { if (c != 'L' && c != 'R') c = 'L'; } else if (cT && c != 'A' && c != 'R' && c != 'T') c = 'A'; }
    made(c); st.prewar = big && old && !st.glass && (c == 'B' || c == 'L' || c == 'F'); const double hg = hash(b.o, 3);
    if (big) st.ground = st.glass || (b.top < 120 && b.kind != 6 && hg < 0.6); else if (row) st.cornice = st.row = c == 'B' || c == 'N' || c == 'L'; else { st.ground = b.kind == 5 || (b.kind == 7 && h3_ < 0.45); st.cornice = old || c == 'B'; }
    if (c == 'I') { st.ground = st.cornice = true; st.row = false; } else if (c == 'F' && hg < 0.8) st.ground = true;
  }
  if (b.flags & 128) { st.col = c5; if (brick) { int q = 0; for (int s = 16; s >= 0; s -= 8) { const int v = (c5 >> s) & 255; q |= (int)lo(255, v * v / 140) << s; } st.col = q; } } // (a brick wall is all tint: the map's colour is a screen's, the tint is light)
  return st;
}

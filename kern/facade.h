// The building walls, as every layer that draws one has them (the towns' houses, the city, the bridges, the airport, the parks and landmarks, what falls): their pictures, a set a quality,
// and the hour on them. A set is one file of the Stage's (stage.h pic::walls_low ..): the stored pictures (assets/walls), fetched and baked by the host (kern/atlas.cpp), put straight into
// textures made here (Stage::walls). With them, the tables the wall programs read, which change while a place is flown over: they are sent again when they have (sync).
//   MEAN      the cells' average colours, a row a quality's size: what a far wall is drawn in
//   FACADES   the ways a wall is put together (a shop under flats, a band, a cornice): 16 bytes each, told by whoever adds one (Words)
//   HOLES     what has been knocked out of them: the World's (wreck.h)
//   CODES, LCODES  what a cell is: cells.h; baked with the lean walls' layers
#pragma once
#include "walls.h"
#include "cells.h"
#include "wreck.h"
namespace game { namespace facade {
struct Words { u8 b[cells::PROGRAMS * 16]; }; static Words WORDS; // (the game's, whichever World added them)
enum { HOLED = SLOTS * DROW };
struct Sheet {
  u32 pic[Walled::PICS]; u8 mean[cells::CELLS * 4 * cells::MEANS]; bool sent; u8 words[sizeof(Words)]; float holes[HOLED];
  // the tables as they are now. A wall's first four numbers, half a number each: the low halves, then the high
  void sync(Kit& K, const Wreck* w) {
    const bool all = !sent; sent = true; if (!pic[Walled::FACADES]) return;
    if (all || differ(words, WORDS.b, sizeof words / 4)) { memcpy(words, WORDS.b, sizeof words); float* o = anew<float>(cells::PROGRAMS * 8); const u16* q = (const u16*)words; for (int k = 0; k < cells::PROGRAMS; k++) for (int c = 0; c < 4; c++) { o[k * 8 + c] = q[k * 8 + c * 2]; o[k * 8 + 4 + c] = q[k * 8 + c * 2 + 1]; } K.texels(pic[Walled::FACADES], 2, cells::PROGRAMS, o, cells::PROGRAMS * 32); }
    if (!w) { bool whole = !all; for (int s = 0; whole && s < HOLED; s++) whole = holes[s] == (s % DROW ? 0 : 1e9f); if (whole) return; for (int s = 0; s < HOLED; s++) holes[s] = s % DROW ? 0 : 1e9f; } else if (!all && !differ(holes, w->D, HOLED)) return; else memcpy(holes, w->D, sizeof holes);
    K.texels(pic[Walled::HOLES], 1 + HOLES, SLOTS, holes, sizeof holes);
  }
};

// ---- which windows are lit
// The share of flats with someone in and a lamp on, of office floors working or being cleaned, of shops open, by the hour (from night photos of Manhattan and the time-use surveys' daily curves:
// homes most at 20 to 22 h and dark from 23 h, offices empty from 18 h but some lit all night, delis and lobbies never closed); the crowns' floodlights, dusk to 2 a.m.
struct Knot { double h, k; };
static const Knot HOME[] = {{0, 0.26}, {1, 0.16}, {3, 0.07}, {5, 0.07}, {6, 0.2}, {7, 0.32}, {8.5, 0.16}, {12, 0.1}, {16, 0.22}, {18, 0.5}, {20, 0.66}, {21.5, 0.66}, {22.5, 0.55}, {23.5, 0.38}, {24, 0.26}},
  OFFICE[] = {{0, 0.13}, {5, 0.12}, {7, 0.36}, {9, 0.85}, {17, 0.82}, {18, 0.62}, {19, 0.42}, {20, 0.3}, {21, 0.24}, {22, 0.2}, {24, 0.13}}, SHOP[] = {{0, 0.24}, {6, 0.26}, {8, 0.7}, {10, 0.92}, {19, 0.92}, {21, 0.74}, {22, 0.48}, {23, 0.32}, {24, 0.24}},
  FLOOD[] = {{0, 1}, {1.8, 1}, {2.2, 0}, {15.9, 0}, {16, 1}, {24, 1}};
template <int N> static double at(const Knot (&K)[N], double h) { for (int i = 1; i < N; i++) if (h <= K[i].h) { const double h0 = K[i - 1].h, h1 = K[i].h; return K[i - 1].k + (K[i].k - K[i - 1].k) * ((h - h0) / (h1 - h0)); } return K[N - 1].k; }
// a place's habits (0 the country, 1 a city, 2 an Alpine valley, 3 islands): how much of each it has, how many hours early to bed, its lamps' warmth, homes with the television on, tower blocks
struct Habits { double home, office, shop, flood, early, warm, tv, city; };
static const Habits HABITS[4] = {{0.7, 0.5, 0.7, 0, 0.8, 0.7, 0.04, 0}, {1, 1, 1, 1, 0, 0, 0.07, 1}, {0.9, 0.6, 0.8, 0, 1.3, 0.85, 0.03, 0}, {0.62, 0.5, 0.7, 0, 0.6, 1, 0.02, 0}};
static double round24(double h) { h -= 24 * __builtin_trunc(h / 24); return h < 0 ? h + 24 : h; }
// the hour's numbers (walls.h hours) under a sky (0: noon); glow: how brightly a lit window shines; awnings: m2 off within which a city's are built, not painted
static void hour(const WeatherNums* w, int folk, double awnings, double glow, double* o) {
  const Habits& P = HABITS[folk]; const double t = w ? w->time : 12, own = round24(t + P.early), h = round24(t); // (its homes keep the place's hours; offices and shops the clock)
  o[0] = glow; o[1] = hi(0.05, lo(1, ((w ? w->sunElev : 0.5) + 0.05) * 3)) * (1 - 0.5 * (w ? w->dark : 0)); o[2] = w ? w->lightsK : 0; o[3] = at(HOME, own) * P.home; o[4] = at(OFFICE, h) * P.office; o[5] = at(SHOP, h) * P.shop; o[6] = at(FLOOD, h) * P.flood; o[7] = P.city; o[8] = P.warm; o[9] = P.tv; o[10] = awnings;
}
static double lit(const WeatherNums* w) { return w ? lo(1, w->lightsK / 0.12) : 0; } // (the first lamps are on early in the dusk)
} }

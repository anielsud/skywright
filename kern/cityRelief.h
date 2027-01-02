// Building relief (src/relief.js: its comments say what each piece is and what it was traced from): cornices, copings, storefronts,
// awnings, stoops, fire escapes, water tower stands. One building's from its descriptor, a flat run of numbers (D_*, then
// its outline, its street walls (0; 1; 1 + how many stretches its ground floor goes in, on a slope), then D_tanks times seven: those stretches (from, to: metres
// along the wall as seen; floor, top, the floor line over it, whether there's none), wall by wall, and its tanks) kept with the tile or group till its relief is made.
#pragma once
#include "cityOut.h"
#include "shopKinds.h"
#include "cells.h"
enum { D_o, D_ck, D_n, D_tanks, D_hasStreet, D_hasF2, D_yFloor, D_eave, D_wTop, D_parapet, D_part, D_yfV, D_flV, D_raised, D_cut, D_top, D_kind, D_tall, D_seed, D_yg, D_cell, D_col, D_bay, D_glass, D_row, D_prewar, D_cornice, D_shop, D_gH, D_band, D_bandCol, D_endDoor, D_kinds, DH = D_kinds + 5 };
static_assert(DH == 37, "kern/town.h RD_H and tools/test/ref/cityKern.js DH say so too");
static const int KINDS_IN = 10, KINDS = 50; // (D_kinds: its shops' kinds, in the order storefront() comes to them: ten to a number, five bits each; 0: by chance. Of a building without shops: the room before each of its walls, quarters of a metre, cityFit.h; 0: not known)
SI int kindAt(const double* d, int i) { if (i >= KINDS) return 0; const i64 v = (i64)d[D_kinds + i / KINDS_IN]; return (int)(v >> (i % KINDS_IN * 5) & 31); }
SI void kindPut(double* d, int i, int kind) { if (i < KINDS) d[D_kinds + i / KINDS_IN] += (double)((i64)kind << (i % KINDS_IN * 5)); }
// a street wall's shops: where each begins, in metres along it, then the wall's end
SI void shopCuts(Vec<double>& cuts, double Lw, double nb, double u0) { const double bw = Lw / nb; cuts.push(0); for (double k = cei((u0 + 1) / 3); 3 * k - 1 < u0 + nb; k++) { const double t = (3 * k - 1 - u0) * bw; if (t > 0.5 && t < Lw - 0.5) cuts.push(t); } cuts.push(Lw); }
enum { R_flat, R_tanks, R_bulkheads, R_plant, R_units, R_hatches, R_cake, R_screen, R_copper, R_flood, R_crownBox, R_rParapet, R_rCornice, R_rBracket, R_rLedge, R_rSill, R_rSign, R_rAwning, R_rCanopy, R_rBulk, R_rCrown, R_rStoop, R_rEscape, R_rEscBox, R_rTower, R_rOut, NRS }; // (roofStats)
static double RSr[NRS];

// ---- colour tables, linear bytes, sent with the city's first job (cityTables.h): each list's start and length
enum { P_brick, P_brown, P_lime, P_glass, P_concrete, P_siding, P_kiosk, P_roofs, P_membrane, P_silver, P_tar, P_gravel, P_pavers, P_green, P_plant, P_unit, P_screen, P_hatch, P_hatchLight, P_copper, P_slate, P_staves, P_cone,
  P_rRow, P_rTenement, P_rStone, P_rCopper, P_rTerra, P_rCoping, P_rMetal, P_rSignB, P_rLetters, P_rAwning, P_rPier, P_rCanopy, P_rStoop, P_rDoor, P_rEscape, P_white, P_post, P_iron, P_ribbon, P_bronze, P_sleek, P_slab, NPAL };
static int palAt[NPAL + 1], palC[256]; static double RT[52]; // (RT: sines and cosines, JavaScript's, to the bit: cityTables.h)
// (a wall's own stuff without its windows)
SI int plainOf(int u) { return u == C_LIME_WIN || u == C_BROWN_WIN || u == C_WHITE_WIN || u == C_IRON_WIN || u == C_RIBBON || u == C_SLAB ? C_LIME : u == C_BRICK_WIN || u == C_POST_WIN || u == C_LOFT_WIN ? C_BRICK : u == C_APT || u == C_WIN_TALL ? C_CONCRETE : u == C_GLASS || u == C_SLEEK || u == C_BRONZE ? C_METAL : u; }
SI int pick(int p, double h) { int n = palAt[p + 1] - palAt[p]; return palC[palAt[p] + (int)flo(h * n) % n]; }

struct Relief {
  W* M; Furn *fe, *fe3, *fl; /* (fl: whole floors of fire escapes, cityStream.h Shape::flight) */ double ox, oz; int detLv; Vec<double>* signs; const double* b; const Pt* P; int n; const double *street, *tanks; int lv, nTanks, unit; const double* rows[64]; // (rows: a wall's stretches)
  Pt* m;
  double hh(int k) { return hash(b[D_o], 700 + k); }
  NI void mitres() {
    Pt* N = mk<Pt>(T, n); m = mk<Pt>(T, n); for (int i = 0; i < n; i++) { const Pt &a = P[i], &c = P[(i + 1) % n]; double dx = c.x - a.x, dz = c.z - a.z, l = h2(dx, dz); if (!l) l = 1; N[i] = {dz / l, -dx / l}; }
    for (int i = 0; i < n; i++) { Pt p = N[(i + n - 1) % n], q = N[i]; double d = 1 + p.x * q.x + p.z * q.z, mx = d > 0.2 ? (p.x + q.x) / d : q.x, mz = d > 0.2 ? (p.z + q.z) / d : q.z, ml = h2(mx, mz); if (ml > 3) { mx *= 3 / ml; mz *= 3 / ml; } m[i] = {mx, mz}; }
  }
  struct OY { double o, y; };
  NI void sweep(const double* edges, const OY* pr, int np, int cell, double s = 1) {
    for (int i = 0; i < n; i++) { if (edges && !edges[i]) continue; int k = (i + 1) % n; const Pt &a = P[i], &c = P[k], &ma = m[i], &mb = m[k]; if (h2(c.x - a.x, c.z - a.z) < 0.3) continue;
      for (int j = 0; j < np - 1; j++) { double o0 = pr[j].o, y0 = pr[j].y, o1 = pr[j + 1].o, y1 = pr[j + 1].y; if (ab(o1 - o0) + ab(y1 - y0) < 0.01) continue;
        P3 q[4] = {{c.x + mb.x * o0, y0, c.z + mb.z * o0}, {a.x + ma.x * o0, y0, a.z + ma.z * o0}, {a.x + ma.x * o1, y1, a.z + ma.z * o1}, {c.x + mb.x * o1, y1, c.z + mb.z * o1}}; M->poly(q, 4, cell, s); } }
  }
  // a wall's own frame: t along it from p, o out from it
  struct Fr { double px, pz, ux, uz, nx, nz; P3 at(double t, double o, double y) const { return {px + ux * t + nx * o, y, pz + uz * t + nz * o}; } };
  static Fr frameOf(Pt p, Pt r) { double L = h2(r.x - p.x, r.z - p.z), ux = (r.x - p.x) / L, uz = (r.z - p.z) / L; return {p.x, p.z, ux, uz, -uz, ux}; }
  NI void q4(P3 a, P3 c, P3 d, P3 e, int cell, double s = 3) { P3 q[4] = {a, c, d, e}; M->poly(q, 4, cell, s); }
  NI void wallBox(const Fr& F, double t0, double t1, double o0, double o1, double y0, double y1, int cell, bool top = true, bool bottom = true) {
    P3 A = F.at(t0, o1, y0), B = F.at(t1, o1, y0), C = F.at(t1, o1, y1), D = F.at(t0, o1, y1), a = F.at(t0, o0, y0), c = F.at(t1, o0, y0), d = F.at(t1, o0, y1), e = F.at(t0, o0, y1);
    q4(A, B, C, D, cell, 1); q4(a, A, D, e, cell, 1); q4(B, c, d, C, cell, 1); if (top) q4(D, C, d, e, cell, 1); if (bottom) q4(a, c, B, A, cell, 1);
  }
  void build(const double* desc, int level) {
    b = desc; lv = level; n = ti(b[D_n]); P = (const Pt*)(b + DH); street = b[D_hasStreet] ? b + DH + 2 * n : 0; tanks = b + DH + 3 * n; nTanks = ti(b[D_tanks]); unit = 0; if (lv < 1 || n < 3 || n > 64) return; bool slope = false; for (int k = 0; k < n; k++) { const int m = street ? ti(street[k]) - 1 : 0; rows[k] = m > 0 ? tanks : 0; if (m > 0) { tanks += 7 * m; nTanks -= m; slope = true; } } Mark mk_(T); mitres(); M->seed = ti(b[D_seed]); M->yg = b[D_yFloor]; /* (D_yg: the lowest ground at its foot: under yFloor where the street falls away, cityFit.h) */ M->top = 0;
    const int cell = ti(b[D_cell]), col = ti(b[D_col]); const bool glass = b[D_glass], row = b[D_row], prewar = b[D_prewar], F2 = b[D_hasF2]; const double yFloor = b[D_yFloor], eave = b[D_eave], wTop = b[D_wTop], parapet = b[D_parapet], yfV = b[D_yfV], flV = b[D_flV], top = b[D_top], gH = b[D_gH], band = b[D_band], o = b[D_o];
    const bool masonry = !glass && (cell < C_WHITE_WIN || cell == C_LOFT_WIN || cell == C_IRON_WIN) && cell != C_APT && cell != C_WIN_TALL && cell != C_CONCRETE && cell != C_METAL && cell != C_GARAGE; const int plain_ = plainOf(cell), plain = plain_ == C_LIME || plain_ == C_BRICK || plain_ == C_METAL ? plain_ : C_CONCRETE;
    static const OY CR[3][5] = {{{0, -0.95}, {0.1, -0.95}, {0.1, -0.45}, {0.7, -0.36}, {0.7, 0}}, {{0, -1.2}, {0.12, -1.2}, {0.12, -0.42}, {0.6, -0.34}, {0.6, 0}}, {{0, -1.6}, {0.15, -1.5}, {0.15, -0.82}, {1.1, -0.64}, {1.1, 0}}}; static const double BR[3][4] = {{2.2, 0.16, 0.62, 0.5}, {1.8, 0.14, 0.55, 0.56}, {2.0, 0.2, 1.0, 0.4}};
    const int cor = parapet > 0 && F2 && b[D_cornice] ? (row ? 0 : prewar ? 2 : 1) : -1; const double big = cor == 2 && top < 30 ? 0.7 : 1; OY prof[6]; if (cor >= 0) for (int k = 0; k < 5; k++) prof[k] = {CR[cor][k].o * big, wTop + CR[cor][k].y * big};
    const bool copper = cor == 2 && hh(2) < 0.3 && top > 25; const int corCol = cor < 0 ? 0 : cor == 0 ? pick(P_rRow, hh(1)) : cor == 1 ? pick(P_rTenement, hh(1)) : copper ? pick(P_rCopper, hh(1)) : hh(2) < 0.42 ? pick(P_rTerra, hh(1)) : pick(P_rStone, hh(1)); double* RS = RSr;
    if (parapet > 0) { M->rel(1); const double t = glass ? 0.25 : 0.32; const OY in[2] = {{-t, wTop}, {-t, eave}};
      if (cor >= 0) { M->color(corCol); prof[5] = {-t, wTop}; sweep(0, prof, 6, cor == 2 && !copper ? C_LIME : C_TRIM); M->color(col); sweep(0, in, 2, plain, 3); RS[R_rCornice]++; }
      else { const double cap = glass ? 0.04 : 0.06, ch = glass ? 0.3 : 0.18; M->color(pick(glass ? P_rMetal : P_rCoping, hh(1))); const OY q[3] = {{cap, wTop - ch}, {cap, wTop}, {-t, wTop}}; sweep(0, q, 3, glass ? C_METAL : C_LIME); M->color(col); sweep(0, in, 2, plain, 3); }
      RS[R_rParapet]++;
    } else if (b[D_part]) { M->rel(1);
      if (prewar && !glass) { const double k = lo(1.4, hi(0.8, (eave - yFloor) / 120)); OY q[6]; for (int i = 0; i < 5; i++) q[i] = {CR[2][i].o * k, eave + CR[2][i].y * k}; q[5] = {0, eave}; M->color(hh(2) < 0.3 ? pick(P_rTerra, hh(1)) : pick(P_rStone, hh(1))); sweep(0, q, 6, C_LIME); }
      else { const double d = glass ? 0.12 : 0.2, h = glass ? 1.1 : 0.7; M->color(pick(glass ? P_rMetal : P_rCoping, hh(1))); const OY q[4] = {{0, eave - h}, {d, eave - h}, {d, eave + 0.05}, {0, eave + 0.05}}; sweep(0, q, 4, glass ? C_METAL : C_LIME); }
      RS[R_rCrown]++; }
    const int bandCol = b[D_bandCol] == b[D_bandCol] ? ti(b[D_bandCol]) : col;
    if (lv >= 2 && F2 && !b[D_raised] && !b[D_cut]) { M->rel(2);
      if (masonry && gH > 0 && band > 0) { const double y = yFloor + gH + band, d = prewar ? 0.2 : 0.14; M->color(bandCol); const OY q[4] = {{0, y - 0.3}, {d, y - 0.3}, {d, y - 0.06}, {0, y}}; if (!slope) sweep(0, q, 4, C_LIME); else courses(q, d, y);
        if (prewar && top > 30 && flV > 2) { const double y2 = eave - 2 * flV + 0.05; if (y2 > y + 6) { const OY w[4] = {{0, y2 - 0.35}, {d, y2 - 0.35}, {d, y2 - 0.08}, {0, y2}}; sweep(0, w, 4, C_LIME); } } RS[R_rLedge]++; }
      const bool close = lv >= detLv;
      if (street) { const bool shop = b[D_shop], escape = close && fe && masonry && (!row || shop || eave - yFloor > 14.5) /* (a row's tall ones and those over shops are flats) */ && eave - yFloor > 9 && eave - yFloor < 28 && flV > 2.4;
        for (int k = 0; k < n; k++) { if (!street[k]) continue; nDoor = 0; Pt p = P[(k + 1) % n], r = P[k]; const double Lw = h2(r.x - p.x, r.z - p.z); if (Lw < 4) continue; const Fr F = frameOf(p, r); const double nb = hi(1, jround(Lw / b[D_bay])), u0 = b[D_endDoor] ? 0 : -flo(nb / 2), bw = Lw / nb;
          if (shop) storefront(F, p, r, k, Lw, nb, u0, bw, gH);
          else if (glass && gH >= 4) { const double tc = (0.5 - u0) * bw, w = lo(7, Lw - 2); if (w < 3) continue; const double yF = floorAt(k, tc); if (!(yF == yF)) continue; const double y = yF + lo(gH - 0.6, 4.2); M->color(pick(P_rCanopy, hh(5))); wallBox(F, hi(0.5, tc - w / 2), lo(Lw - 0.5, tc + w / 2), 0, 2.6, y, y + 0.35, C_TRIM); RS[R_rCanopy]++; }
          else if (close && !row && top > 14 && gH > 0 && b[D_kind] != 3 && b[D_kind] != 4 && b[D_kind] != 6 && Lw > 9 && hh(6) < 0.6) { const double tc = (0.5 - u0) * bw, yF = floorAt(k, tc); if (yF == yF) canopy(F, tc, yF, hh(7)); }
          else if (close && (row || cor == 0) && top < 22 && Lw >= 4.5) { const double nl = hi(1, jround(Lw / 6.1)), lw = Lw / nl; if (lv >= 3) M->rel(3); for (int j = 0; j < nl && j < 24; j++) { double h = hash(o * 17 + k, j), tc = j * lw + (h < 0.5 ? 1.45 : lw - 1.45), yF = floorAt(k, tc); if (yF == yF) stoop(F, Lw, tc, yF, rows[k] ? 0.25 : lo(b[D_yFloor] - b[D_yg], 0.5), h, kindAt(b, k) / 4.0, j * lw, (j + 1) * lw); } M->rel(2); }
          if (close && !glass && flV > 2.4 && cell < cells::CELLS) windows(F, k, Lw, nb, bw, cell, yFloor + gH + band, yfV, flV, eave, o);
          if (close && Lw > 7 && top > 14 && gH > 0 && b[D_kind] != 3 && b[D_kind] != 4 && (shop || !(row || cor == 0)) && hh(47) < 0.07) shed(F, k, Lw, hh(48));
          if (escape && Lw >= 6.5) { const double nl = hi(1, jround(Lw / 7.6)), lw = Lw / nl; for (int j = 0; j < nl && j < 16; j++) if (hash(o * 13 + k, j + 50) < 0.8) fireEscape(F, j * lw, (j + 1) * lw, highest(k, j * lw, (j + 1) * lw), gH, band, yfV, flV, eave, hash(o * 13 + k, j + 90)); }
        } }
      if (fe && close) for (int i = 0; i < nTanks; i++) waterTower(tanks + i * 7);
      if (lv >= 3 && masonry && prewar && street && flV > 2.4) { M->rel(3); M->color(bandCol); const double y0 = yFloor + gH + band + 1; for (double y = cei((y0 - yfV) / flV) * flV + yfV + 0.05; y < eave - 1.5 && y < yFloor + 30; y += flV) { double some[64]; if (slope) for (int k = 0; k < n; k++) { some[k] = street[k]; for (int i = 0; rows[k] && i < street[k] - 1; i++) if (rows[k][i * 7 + 3] > y - 0.3) some[k] = 0; } const OY q[4] = {{0, y - 0.1}, {0.09, y - 0.1}, {0.09, y}, {0, y + 0.06}}; sweep(slope ? some : street, q, 4, C_LIME); RS[R_rSill]++; } } }
    if (lv >= 3 && cor >= 0 && street && wTop - yFloor < 40) { const double *br = BR[cor], fo = prof[2].o, yb = prof[2].y; M->rel(3); M->color(corCol);
      for (int k = 0; k < n; k++) { if (!street[k]) continue; Pt a = P[(k + 1) % n], c = P[k]; const double Lw = h2(c.x - a.x, c.z - a.z), nb = flo(Lw / (br[0] * big)); if (nb < 2) continue; const Fr F = frameOf(a, c); for (int j = 0; j <= nb; j++) { const double tt = (Lw * (j + 0.5)) / (nb + 1); wallBox(F, tt - br[1] / 2 * big, tt + br[1] / 2 * big, fo, br[2] * big, yb - br[3] * big, yb, C_TRIM, false); RS[R_rBracket]++; } } }
    M->rel(0);
  }
  // a street wall's floor at t along it (NaN: none there); the highest between two
  double floorAt(int k, double t) const { const double* q = rows[k]; if (!q) return b[D_yFloor]; const int m = ti(street[k]) - 1; int i = 0; while (i < m - 1 && t >= q[i * 7 + 1]) i++; q += i * 7; return q[5] ? NUL : q[2]; }
  double highest(int k, double a, double z) const { const double* q = rows[k]; if (!q) return b[D_yFloor]; double y = -INF; for (int i = 0; i < ti(street[k]) - 1; i++, q += 7) if (q[1] > a && q[0] < z) y = hi(y, q[2]); return y; }
  // the belt course over the ground floor, on a slope: at its own level wherever no stretch stands higher; and one over each stretch well away from it
  NI void courses(const OY* pr, double d, double y) {
    double all[64]; for (int k = 0; k < n; k++) { all[k] = 1; for (int i = 0; rows[k] && i < street[k] - 1; i++) if (rows[k][i * 7 + 3] > y + 0.05) all[k] = 0; } sweep(all, pr, 4, C_LIME);
    for (int k = 0; k < n; k++) if (const double* q = rows[k]) { const Pt p = P[(k + 1) % n], r = P[k]; if (h2(r.x - p.x, r.z - p.z) < 0.3) continue; const Fr F = frameOf(p, r); for (int i = 0; i < street[k] - 1; i++, q += 7) { if (!q[5] && ab(q[3] - y) > 0.6) wallBox(F, q[0], q[1], 0, d, q[3] - 0.3, q[3], C_LIME); if (!all[k] && q[3] <= y + 0.05) wallBox(F, q[0], q[1], 0, d, y - 0.3, y, C_LIME); } }
  }
  // (down: how far the ground may lie under the floor at a door: the flight goes on that much, a few steps more, under the walk where it isn't so low)
  // room: from the wall to the road (0: not known). Straight out only where that leaves CLEAR of sidewalk; else down along the wall, from a to z the lot's own stretch of it; and none where even that is in the way
  static constexpr double CLEAR = 2.4, PASS = 1.2;
  NI void stoop(const Fr& F, double Lw, double tc, double yFloor, double down, double h, double room, double a, double z) {
    if (room > 0 && room < 1.2 + (6 + cei(down / (1.7 / 7) - 0.05)) * 0.32 + 0.15 + CLEAR) { if (room >= 1.3 + PASS) sideStoop(F, tc, yFloor, down, h, tc - a < z - tc, lo(z, Lw - 0.1) - tc, tc - hi(a, 0.1)); return; }
    const double Wd = 1.9, yF = yFloor - down, rise = 1.7 + down, N = 7 + cei(down / (1.7 / 7) - 0.05), tr = 0.32, land = 1.2, D = land + (N - 1) * tr, cw = 0.3, rail = 0.9; if (tc - Wd / 2 - cw < 0.2 || tc + Wd / 2 + cw > Lw - 0.2) return; const double t0 = tc - Wd / 2, t1 = tc + Wd / 2; const int sc = pick(P_rStoop, h); M->color(sc);
    for (int i = 0; i < N; i++) { const double oi = i ? land + (i - 1) * tr : 0, o1 = land + i * tr, y = yF + rise * (1 - i / N), yb = yF + rise * (1 - (i + 1) / N); if (i < N - 1) q4(F.at(t0, o1, yb), F.at(t1, o1, yb), F.at(t1, o1, y), F.at(t0, o1, y), C_LIME); q4(F.at(t0, oi, y), F.at(t0, o1, y), F.at(t1, o1, y), F.at(t1, oi, y), C_LIME); }
    const double yb = yF + rise / N, yL = yF; q4(F.at(t0, D, yL), F.at(t1, D, yL), F.at(t1, D, yb), F.at(t0, D, yb), C_LIME);
    for (int e = 0; e < 2; e++) { const double a = e ? t1 : t0 - cw, c = e ? t1 + cw : t0, oe = D + 0.15; auto yt = [&](double q) { return yF + (q <= land ? rise : rise * (1 - (q - land) / (D - land + tr))) + rail; }; const double yl = yt(land), y0 = yt(0);
      auto side = [&](double t, bool f) { P3 q[5] = {F.at(t, 0, yL), F.at(t, oe, yL), F.at(t, oe, yF + 0.95), F.at(t, land, yl), F.at(t, 0, y0)}; if (!f) { P3 w = q[0]; q[0] = q[4]; q[4] = w; w = q[1]; q[1] = q[3]; q[3] = w; } M->poly(q, 5, C_LIME); }; side(a, true); side(c, false);
      q4(F.at(a, 0, y0), F.at(a, land, yl), F.at(c, land, yl), F.at(c, 0, y0), C_LIME); q4(F.at(a, land, yl), F.at(a, oe, yF + 0.95), F.at(c, oe, yF + 0.95), F.at(c, land, yl), C_LIME); q4(F.at(a, oe, yL), F.at(c, oe, yL), F.at(c, oe, yF + 0.95), F.at(a, oe, yF + 0.95), C_LIME); }
    upperDoor(F, tc, yF + rise, h, sc);
  }
  struct Door { double t, y; } doors[24]; int nDoor; // (of the wall in hand)
  // the door at the top of a stoop, and the hood over it
  NI void upperDoor(const Fr& F, double tc, double yd, double h, int sc) {
    static const struct { double most; int cell; float u0, v0, u1, v1; } DOOR[3] = {{0.55, C_RUST_DOOR, 46, 24, 82, 116}, {0.9, C_WOOD_DOOR, 40, 22, 88, 128}, {1.01, C_CLAP_DOOR, 42, 24, 86, 128}}; // (the painted ones of the walls' pictures, cut out of their cells: tools/bake/walls/paint.js, of 128)
    const double dw = 1.5, dh = 2.7, d0 = tc - dw / 2, q = frac(h * 7.3); int i = 0; while (q >= DOOR[i].most) i++; const auto& D = DOOR[i]; M->color(sc); for (int e = 0; e < 2; e++) wallBox(F, e ? d0 + dw : d0 - 0.2, e ? d0 + dw + 0.2 : d0, 0, 0.4, yd, yd + dh + 0.15, C_LIME, false, false); /* (stone jambs, and the door set back between them, but out past the string course, which would run across it; a place is kept in sixteenths of a metre) */ M->color(0xffffff); const u32 n0 = M->n; q4(F.at(d0, 0.27, yd), F.at(d0 + dw, 0.27, yd), F.at(d0 + dw, 0.27, yd + dh), F.at(d0, 0.27, yd + dh), D.cell);
    for (u32 k = n0; k < M->n; k++) { const u32 e = k - n0; M->uv[k * 2] = half((e == 1 || e == 2 ? D.u1 : D.u0) / 128); M->uv[k * 2 + 1] = half(1 - (e < 2 ? D.v1 : D.v0) / 128); } if (nDoor < 24) doors[nDoor++] = {tc, yd};
    M->color(sc); wallBox(F, d0 - 0.3, d0 + dw + 0.3, 0, 0.5, yd + dh, yd + dh + 0.45, C_LIME); if (lv >= 3) for (int e = 0; e < 2; e++) { const double t = e ? d0 + dw + 0.1 : d0 - 0.22; wallBox(F, t, t + 0.12, 0, 0.3, yd + dh - 0.35, yd + dh + 0.15, C_LIME, false); } RSr[R_rStoop]++;
  }
  // the flight along the wall: the landing before the door, a cheek wall before both and across the closed end, and the steps down the way the lot is wider (on: on along the wall's own way; r, l: how much of the lot is on and back from the door)
  NI void sideStoop(const Fr& F, double tc, double yFloor, double down, double h, bool on, double r, double l) {
    const double yF = yFloor - down, rise = 1.7 + down, N = 7 + cei(down / (1.7 / 7) - 0.05), half = 0.85, cw = 0.2, od = 1.1, oe = od + cw, rail = 0.9, far = on ? r : l, back = on ? l : r, tr = lo(0.3, (far - half - 0.25) / (N - 1)); if (tr < 0.22 || back < half + cw) return;
    const double land = 2 * half, ue = land + (N - 1) * tr + 0.15, yd = yF + rise, yl = yd + rail, yn = yF + 0.95, s = on ? 1 : -1, t0 = tc - s * half; const int sc = pick(P_rStoop, h); M->color(sc);
    struct Q3 { double u, o, y; }; auto face = [&](const Q3* q, int n) { P3 w[5]; for (int i = 0; i < n; i++) { const Q3& e = q[on ? i : n - 1 - i]; w[i] = F.at(t0 + s * e.u, e.o, e.y); } M->poly(w, n, C_LIME, 3); }; auto quad = [&](Q3 a, Q3 c, Q3 d, Q3 e) { const Q3 q[4] = {a, c, d, e}; face(q, 4); };
    for (int i = 0; i < N; i++) { const double u0 = i ? land + (i - 1) * tr : 0, u1 = land + i * tr, y = yF + rise * (1 - i / N), yb = yF + rise * (1 - (i + 1) / N); if (i < N - 1) quad({u0, 0, y}, {u0, od, y}, {u1, od, y}, {u1, 0, y}); quad({u1, od, yb}, {u1, 0, yb}, {u1, 0, y}, {u1, od, y}); }
    const Q3 out[5] = {{-cw, oe, yF}, {ue, oe, yF}, {ue, oe, yn}, {land, oe, yl}, {-cw, oe, yl}}, in[5] = {{0, od, yl}, {land, od, yl}, {ue, od, yn}, {ue, od, yF}, {0, od, yF}}; face(out, 5); face(in, 5);
    quad({-cw, od, yl}, {-cw, oe, yl}, {land, oe, yl}, {land, od, yl}); quad({land, od, yl}, {land, oe, yl}, {ue, oe, yn}, {ue, od, yn}); quad({ue, oe, yF}, {ue, od, yF}, {ue, od, yn}, {ue, oe, yn});
    quad({-cw, 0, yF}, {-cw, oe, yF}, {-cw, oe, yl}, {-cw, 0, yl}); quad({0, od, yd}, {0, 0, yd}, {0, 0, yl}, {0, od, yl}); quad({-cw, 0, yl}, {-cw, od, yl}, {0, od, yl}, {0, 0, yl});
    upperDoor(F, tc, yd, h, sc);
  }
  NI void inst(Furn* K, double x, double y, double z, double ax, double az, double sx, double sy, double sz, double rise, int col, int cell = C_TRIM) { if (K->n >= 32767) return; /* (the most one draw takes: over it none would be drawn) */ /* (3: the metres an iron lattice's picture is wide, seen from above or below) */
    u32 j = K->add(x - ox, y, z - oz, ax, az, sx, sy, sz, 3, cell, cell, ti(b[D_seed]), 0, col, col, h2(sx, sz) / 2 + 0.1, sy + ab(rise)); if (rise) { K->mx[j * 16 + 1] = rise; K->ex[j * 6 + 1] = K->ex[j * 6 + 1] - ab(rise) / 2; K->ex[j * 6 + 4] = K->ex[j * 6 + 4] + ab(rise) / 2; } RSr[R_rEscBox]++;
  }
  NI void waterTower(const double* t) {
    Furn* K = fe; const double x = t[0], y = t[1], z = t[2], ux = t[3], uz = t[4], D = t[5], legs = t[6], vx = -uz, vz = ux, c = 0.4 * D, hT = legs + 0.4; const int col = 0x1c1c1c;
    auto put = [&](double a, double q, double yy, double ax, double az, double sx, double sy, double sz, double rise = 0) { inst(K, x + ux * a + vx * q, yy, z + uz * a + vz * q, ax, az, sx, sy, sz, rise, col); };
    put(-c, -c, y, ux, uz, 0.22, hT, 0.22); put(c, -c, y, ux, uz, 0.22, hT, 0.22); put(c, c, y, ux, uz, 0.22, hT, 0.22); put(-c, c, y, ux, uz, 0.22, hT, 0.22);
    if (legs > 1.2) { const double E[4][4] = {{0, -c, ux, uz}, {0, c, ux, uz}, {-c, 0, vx, vz}, {c, 0, vx, vz}}; for (int e = 0; e < 4; e++) { const double* q = E[e]; put(q[0], q[1], y + legs * 0.5, q[2], q[3], 2 * c, 0.14, 0.12); put(q[0], q[1], y + legs * 0.5 - 0.05, q[2], q[3], 2 * c, 0.08, 0.06, legs * 0.9); } }
    if (lv >= 3) { K = fe3; const double yr = y + hT + 0.95 * D, ap = yr + 0.335 * D; put(0, 0, ap - 0.15, ux, uz, 0.18, 0.6, 0.18); put(0.5 * D + 0.2, -0.22, y, ux, uz, 0.05, yr - y, 0.05); put(0.5 * D + 0.2, 0.22, y, ux, uz, 0.05, yr - y, 0.05);
      const double R = 0.5 * D + 0.035, sl = 2 * R * RT[20] * 1.03; static const double H[3] = {0.14, 0.38, 0.66}; for (int f = 0; f < 3; f++) for (int k = 0; k < 10; k++) { const double cs = RT[k], sn = RT[10 + k]; put(cs * R, sn * R, y + hT + H[f] * 0.95 * D, -sn * ux + cs * vx, -sn * uz + cs * vz, sl, 0.1, 0.05); } }
    RSr[R_rTower]++;
  }
  // the way down to a shop's cellar, in the sidewalk before it: two steel leaves in a frame, shut, clear of its door at dc (#993)
  NI void cellar(const Fr& F, double a, double z, double dc, double y, double h) {
    const double W = 1.5, D = 1.7, o = 0.3 + D / 2, t = dc - a > z - dc ? a + 0.25 + W / 2 : z - 0.25 - W / 2; if (ab(t - dc) < W / 2 + 0.7) return; const int col = h < 0.6 ? 0x7a776f : h < 0.85 ? 0x59645c : 0x7a5f4e;
    auto put = [&](double q, double e, double y0, double sx, double sy, double sz, int c, int cell) { inst(fe, F.px + F.ux * (t + q) + F.nx * (o + e), y0, F.pz + F.uz * (t + q) + F.nz * (o + e), F.ux, F.uz, sx, sy, sz, 0, c, cell); };
    put(0, 0, y - 0.3, W + 0.16, 0.35, D + 0.16, 0x77736b, C_LIME); for (int k = -1; k < 2; k += 2) { put(k * W / 4, 0, y, W / 2 - 0.02, 0.09, D, col, C_METAL); put(k * 0.09, D * 0.3, y + 0.09, 0.03, 0.035, 0.16, 0x2a2b2c, C_TRIM); put(k * (W / 2 - 0.06), -D * 0.3, y + 0.09, 0.05, 0.015, 0.2, 0x2a2b2c, C_TRIM); put(k * (W / 2 - 0.06), D * 0.3, y + 0.09, 0.05, 0.015, 0.2, 0x2a2b2c, C_TRIM); }
  }
  // the scaffold over the sidewalk that so many houses stand behind for years: posts and braces, a deck, painted boards round it (#993)
  NI void shed(const Fr& F, int k, double Lw, double h) {
    const int m = (int)hi(2, jround((Lw - 0.4) / 2.5)); const double bay = (Lw - 0.4) / m, D = 2.7, H = 3.05; const int board = h < 0.5 ? 0x06281a : h < 0.8 ? 0x081f45 : 0x46361e, pipe = 0x34393c /* (as light is counted, not as a screen has it) */;
    auto put = [&](double t, double o, double y, double sx, double sy, double sz, int c, double rise = 0, int cell = C_TRIM) { inst(fe, F.px + F.ux * t + F.nx * o, y, F.pz + F.uz * t + F.nz * o, F.ux, F.uz, sx, sy, sz, rise, c, cell); };
    double y = NUL; for (int i = 0; i <= m; i++) { const double t = 0.2 + i * bay, g = floorAt(k, lo(hi(t, 0.05), Lw - 0.05)); if (g == g) y = y == y ? hi(y, g) : g; } if (!(y == y)) return; // (level: from its highest floor)
    for (int i = 0; i <= m; i++) { const double t = 0.2 + i * bay; double g = floorAt(k, lo(hi(t, 0.05), Lw - 0.05)); if (!(g == g)) g = y; for (int e = 0; e < 2; e++) { const double o = e ? D - 0.1 : 0.45; put(t, o, g - 0.3, 0.07, y + H - g + 0.3, 0.07, pipe); put(t, o, g - 0.02, 0.3, 0.06, 0.3, 0x2c1e10); } put(t, D / 2, y + H - 0.16, 0.1, 0.16, D, 0x241d13); }
    for (int i = 0; i < m; i++) { const double t = 0.2 + (i + 0.5) * bay; put(t, D + 0.02, y + H, bay - 0.015, 1.15, 0.03, board); put(t, D - 0.1, y + H - 0.55, bay, 0.05, 0.05, pipe); if (i % 2 == 0) { put(t, 0.45, y + 1.4, bay, 0.045, 0.045, pipe, 1.9); put(t, 0.45, y + 1.4, bay, 0.045, 0.045, pipe, -1.9); } put(t, D * 0.5, y + H - 0.24, 0.16, 0.09, 0.16, 0xd9d6c8); }
    put(Lw / 2, D / 2, y + H, Lw, 0.05, D, 0x2a2319); put(Lw / 2, D + 0.05, y + H + 1.13, Lw, 0.05, 0.1, 0x14100b); for (int e = 0; e < 2; e++) put(e ? Lw - 0.02 : 0.02, D / 2, y + H, 0.03, 1.15, D, board);
  }
  NI void fireEscape(const Fr& F, double a, double z, double yF, double gH, double band, double yfV, double flV, double eave, double h) {
    const double Wd = lo(4.2, z - a - 1.4), t0 = (a + z) / 2 - Wd / 2 + (h - 0.5) * (z - a - Wd - 1.2), t1 = t0 + Wd, D = 1.1; if (Wd < 2.4) return; const int nc = palAt[P_rEscape + 1] - palAt[P_rEscape]; int col = palC[palAt[P_rEscape] + (int)flo(h * 17.7 * nc) % nc]; if (frac(h * 41.3) < 0.8) col = frac(h * 97.7) < 0.7 ? 0x17181a : 0x24211f; /* (most are painted black) */ Furn* K1 = lv >= 3 ? fe3 : fe;
    auto put = [&](Furn* K, double t, double o, double y, double sx, double sy, double sz, double rise = 0, int cell = C_TRIM) { inst(K, F.px + F.ux * t + F.nx * o, y, F.pz + F.uz * t + F.nz * o, F.ux, F.uz, sx, sy, sz, rise, col, cell); }; const int IRON = C_RAIL_IRON; /* (bars one sees through: rails, landings, treads) */
    const double y1 = yF + gH + band, fl0 = cei((y1 + 0.5 - yfV) / flV), tm = (t0 + t1) / 2; double ys[24]; int ny = 0; for (double f = fl0; yfV + f * flV < eave - 1.5 && ny < 24; f++) ys[ny++] = yfV + f * flV - 0.05; if (ny < 2) return; const bool ultra = lv >= 3;
    for (int i = 0; i + 1 < ny; i++) { const double y = ys[i], rise = ys[i + 1] - y, dir = i % 2 ? -1 : 1; u32 q = fl->add(F.px + F.ux * tm + F.nx * D / 2 - ox, y, F.pz + F.uz * tm + F.nz * D / 2 - oz, F.ux, F.uz, dir * Wd, rise, D, 3, IRON, C_TRIM, ti(b[D_seed]), 0, col, col, h2(Wd, D) / 2 + 0.1, rise * 1.35); fl->ex[q * 6 + 1] -= 0.2f; RSr[R_rEscBox]++; }
    { const double y = ys[ny - 1]; put(fe, tm, D / 2, y - 0.05, Wd, 0.05, D, 0, IRON); put(fe, tm, D - 0.02, y, Wd, 0.97, 0.03, 0, IRON); put(fe, t0 + 0.02, D / 2, y, 0.03, 0.97, D, 0, IRON); put(fe, t1 - 0.02, D / 2, y, 0.03, 0.97, D, 0, IRON); } /* (the last landing: no stair up from it) */
    if (ultra) { const double y = ys[0], lh = lo(3.2, y - yF - 0.6), t = t1 - 0.5; put(K1, t - 0.22, D - 0.35, y - lh, 0.05, lh, 0.05); put(K1, t + 0.22, D - 0.35, y - lh, 0.05, lh, 0.05); for (int k = 1; k < 5; k++) put(K1, t, D - 0.35, y - lh + (lh * k) / 5, 0.44, 0.03, 0.03); }
    RSr[R_rEscape]++;
  }
// the windows of a street wall over its ground floor, those near the street (#993): a sill that stands out, and in some, more in some houses than in others, an air conditioner
  NI void windows(const Fr& F, int k, double Lw, double nb, double bw, int cell, double y0, double yfV, double flV, double eave, double o) {
    static const int UNIT[4] = {0xb9b5a8, 0xa39d8c, 0xc9c7c0, 0x8f8c84}; const float* w = cells::CELL[cell]; if (w[6] != 0 || w[0] <= 0 || w[2] >= 1 || w[2] <= w[0]) return; const double wide = (w[2] - w[0]) * bw, much = hh(41) < 0.2 ? 0 : 0.05 + 0.3 * hh(42); if (wide < 0.6 || wide > 3.2) return;
    auto put = [&](double t, double q, double y, double sx, double sy, double sz, int col) { inst(fe, F.px + F.ux * t + F.nx * q, y, F.pz + F.uz * t + F.nz * q, F.ux, F.uz, sx, sy, sz, 0, col); }; const int stone = hh(43) < 0.5 ? 0x8d8678 : hh(43) < 0.8 ? 0x6e675c : 0x5d3a2c;
    int row = 0; for (double f = cei((y0 - yfV) / flV - w[1] + 0.02); row < 7 && yfV + (f + w[3]) * flV < eave - 0.2; f++, row++) { const double y = yfV + (f + w[1]) * flV; for (int i = 0; i < nb && i < 60; i++) { const double t = (i + (w[0] + w[2]) / 2) * bw; bool door = false; for (int e = 0; e < nDoor; e++) door |= ab(doors[e].t - t) < wide / 2 + 1 && y > doors[e].y - 0.3 && y < doors[e].y + 3.3; if (door) continue; /* (no sill across a stoop's door) */
      if (row < 3) put(t, 0.07, y - 0.12, wide + 0.24, 0.12, 0.14, stone);
      const double h = hash(o * 19 + k * 7 + i, row * 5 + 3); if (h >= much) continue; const double sx = lo(0.68, wide * 0.85), q = frac(h * 531.7), at = t + (wide > 1.5 ? (q < 0.5 ? -1 : 1) * (wide - sx) * 0.42 : 0); const int c = UNIT[(int)flo(q * 4) & 3]; put(at, 0.17, y, sx, 0.42, 0.34, c); if (row < 3) put(at, 0.35, y + 0.05, sx - 0.1, 0.32, 0.03, 0x4c4a45); } }
  }
// what a shop has out on the sidewalk, from a to z along its front, clear of its door at dc
  NI void outside(const Fr& F, int out, double a, double z, double dc, double y, double s, bool awning) {
    auto col = [&](int c) { M->color(shops::light(c)); }; auto leg = [&](double t, double o, double w, double y0, double y1) { wallBox(F, t - w, t + w, o - w, o + w, y0, y1, C_TRIM, false, false); };
    for (int e = 0; e < 2; e++) { const double b0 = e ? dc + 0.8 : a + 0.1, b1 = e ? z - 0.1 : dc - 0.8, w = b1 - b0; if (w < 0.9) continue; auto h = [&](int k) { return frac(s * (17.3 + k * 7.7) + e * 0.37); };
      if (out == shops::OUT_FRUIT) { // (a stand: a green skirt, its trays sloping to the street, each of one thing)
        static const int FRUIT[8] = {0xe88a18, 0xc02018, 0x5a9a28, 0xf0d030, 0x7a3a8a, 0xd8c078, 0x2a6a24, 0xe05a20}; const int nt = ti(lo(6, hi(2, jround(w / 0.6)))); const double tw = w / nt; col(0x2a5a34); wallBox(F, b0, b1, 0.15, 1.05, y, y + 0.55, C_TRIM, false, false);
        for (int i = 0; i < nt; i++) { col(FRUIT[(int)flo(h(i) * 8) & 7]); const double t0 = b0 + i * tw, t1 = t0 + tw - 0.04; q4(F.at(t0, 1.05, y + 0.6), F.at(t1, 1.05, y + 0.6), F.at(t1, 0.15, y + 0.98), F.at(t0, 0.15, y + 0.98), C_TRIM); } }
      else if (out == shops::OUT_FLOWERS) { static const int BLOOM[6] = {0xe04a80, 0xf0d030, 0xf4f0f0, 0xc02030, 0x8a4ab0, 0xf09030}; const int nt = ti(lo(6, flo(w / 0.45))); for (int i = 0; i < nt; i++) for (int r = 0; r < 2; r++) { const double t = b0 + 0.22 + i * 0.45, o = 0.35 + r * 0.45, y1 = y + (r ? 0.3 : 0.55); col(0x4a5a50); wallBox(F, t - 0.14, t + 0.14, o - 0.14, o + 0.14, y, y1, C_TRIM, false, false); col(BLOOM[(int)flo(h(i * 2 + r) * 6) % 6]); wallBox(F, t - 0.2, t + 0.2, o - 0.2, o + 0.2, y1, y1 + 0.28, C_TRIM, true, false); } }
      else if (out == shops::OUT_BOXES) { static const int BOX[5] = {0xa07848, 0x1c4fa0, 0xb01c1c, 0x707478, 0xd8a020}; for (int i = 0; i < 3; i++) { const double t = b0 + 0.35 + i * 0.75; if (t + 0.3 > b1) break; const double k = h(i), y1 = y + 0.4 + k * 0.7; col(BOX[(int)flo(k * 49) % 5]); wallBox(F, t - 0.3, t + 0.3, 0.12, 0.7, y, y1, C_TRIM, true, false); } }
      else if (out == shops::OUT_POLE) { if (e) continue; static const int BAND[5] = {0xe8e8e8, 0xb81e1e, 0xe8e8e8, 0x1c4fa0, 0xe8e8e8}; const double t = a - 0.02, y0 = y + 1.7; for (int i = 0; i < 5; i++) { col(BAND[i]); wallBox(F, t - 0.09, t + 0.09, 0.26, 0.44, y0 + i * 0.17, y0 + (i + 1) * 0.17, C_TRIM, false, false); } col(0xb0b4b8); wallBox(F, t - 0.12, t + 0.12, 0.2, 0.47, y0 - 0.1, y0, C_TRIM); wallBox(F, t - 0.12, t + 0.12, 0.2, 0.47, y0 + 0.85, y0 + 0.95, C_TRIM); }
      else if (out == shops::OUT_TABLES) { static const int SHADE[4] = {0xb01c1c, 0x1f5a38, 0xe8e0cc, 0x1c2c5a}; const int nt = ti(lo(3, flo(w / 1.7))), shade = SHADE[(int)flo(h(9) * 4) & 3]; const bool shady = !awning && h(8) < 0.6;
        for (int i = 0; i < nt; i++) { const double t = b0 + w * (i + 0.5) / nt, o = 0.95; col(0xd8d0c0); wallBox(F, t - 0.33, t + 0.33, o - 0.33, o + 0.33, y + 0.7, y + 0.75, C_TRIM); col(0x2a2a2c); leg(t, o, 0.035, y, y + 0.7);
          for (int c = 0; c < 2; c++) { const double q = t + (c ? 0.62 : -0.62), k = c ? 0.17 : -0.17; wallBox(F, q - 0.19, q + 0.19, o - 0.19, o + 0.19, y + 0.4, y + 0.45, C_TRIM); wallBox(F, q + k - 0.02, q + k + 0.02, o - 0.19, o + 0.19, y, y + 0.85, C_TRIM); }
          if (shady) { leg(t, o, 0.025, y + 0.75, y + 2.45); col(shade); const double R_ = 0.95, y0 = y + 2.05; const P3 top = F.at(t, o, y0 + 0.45), c[4] = {F.at(t - R_, o + R_ - 0.15, y0), F.at(t + R_, o + R_ - 0.15, y0), F.at(t + R_, o - R_ + 0.15, y0), F.at(t - R_, o - R_ + 0.15, y0)}; for (int q = 0; q < 4; q++) { const P3 f[3] = {c[q], c[(q + 1) & 3], top}, g[3] = {c[(q + 1) & 3], c[q], top}; M->poly(f, 3, C_TRIM); M->poly(g, 3, C_TRIM); } } } } }
    RSr[R_rOut]++;
  }
  // an apartment house's canopy: canvas on poles, from its door to the curb
  NI void canopy(const Fr& F, double tc, double y, double h) {
    static const int CANVAS[5] = {0x1f4a32, 0x5a1420, 0x1c2c5a, 0x202020, 0x1f4a32}; const double w = 1.15, D = 3.3, y0 = y + 2.5, y1 = y + 2.95; M->color(shops::light(CANVAS[(int)flo(h * 5) % 5]));
    const P3 a = F.at(tc - w, 0, y0), b_ = F.at(tc + w, 0, y0), c = F.at(tc + w, D, y0), d = F.at(tc - w, D, y0), A = F.at(tc, 0, y1 + 0.2), B = F.at(tc, D, y1 + 0.2), a1 = F.at(tc - w, 0, y1), b1 = F.at(tc + w, 0, y1), c1 = F.at(tc + w, D, y1), d1 = F.at(tc - w, D, y1);
    q4(a, d, d1, a1, C_TRIM); q4(d, a, a1, d1, C_TRIM); q4(c, b_, b1, c1, C_TRIM); q4(b_, c, c1, b1, C_TRIM); q4(d1, B, A, a1, C_TRIM); q4(B, c1, b1, A, C_TRIM); q4(a1, A, B, d1, C_TRIM); q4(A, b1, c1, B, C_TRIM); const P3 f[5] = {d, c, c1, B, d1}; M->poly(f, 5, C_TRIM);
    M->color(shops::light(0xb09050)); for (int e = 0; e < 2; e++) { const double t = tc + (e ? w - 0.06 : 0.06 - w); wallBox(F, t - 0.04, t + 0.04, D - 0.12, D - 0.04, y, y0, C_TRIM, false, false); } RSr[R_rCanopy]++;
  }
  NI void storefront(const Fr& F, Pt p, Pt r, int k_, double Lw, double nb, double u0, double bw, double gH) { // (a pier between two shops at different levels goes from the lower one's floor to the upper one's top)
    auto sh = [&](double k) { return hash(b[D_o] * 31 + k + k_ * 101, 911); }; const double pw = 0.2; double yWas = NUL; Vec<double> cuts(T, 64); shopCuts(cuts, Lw, nb, u0);
    for (u32 i = 0; i < cuts.n; i++) { const double t = cuts[i], s = sh(i), c = lo(hi(t, pw), Lw - pw), yN = i == cuts.n - 1 ? NUL : floorAt(k_, (t + cuts[i + 1]) / 2), yL = yN == yN ? yWas < yN ? yWas : yN : yWas, yH = yN == yN ? yWas > yN ? yWas : yN : yWas, yF = yN, yS0 = yF + gH * 0.8, yS1 = yF + gH - 0.04, yA = yF + gH * 0.76; yWas = yN;
      if (yL == yL) { M->color(pick(P_rPier, sh(97))); wallBox(F, c - pw, c + pw, 0, 0.22, yL - 0.3, yH + gH - 0.04 + 0.04, C_TRIM, true, false); } if (i == cuts.n - 1) break; const int told = kindAt(b, unit++), kind = told ? told : shops::any(frac(s * 53.1)); if (!(yF == yF)) continue;
      const double a = lo(cuts[i] + pw, Lw), z = hi(cuts[i + 1] - pw, 0), w = z - a; if (w < 1.2) continue; const shops::Kind& K = shops::KIND[kind]; const int neon = shops::neonOf(kind, s); const double q = sh(i + 41);
      M->color(shops::light(neon >= 0 ? 0x141216 : shops::GROUND[shops::faceOf(kind, s)])); wallBox(F, a, z, 0, 0.3, yS0, yS1, C_TRIM);
      if (signs) { const double v[10] = {p.x, p.z, r.x, r.z, a, z, yS0, yS1, s, (double)kind}; signs->put(v, 10); } else { const double lw = w * (0.45 + 0.3 * frac(s * 13.7)), lm = a + (w - lw) / 2, lh = (yS1 - yS0) * 0.42, ym = (yS0 + yS1) / 2; M->color(pick(P_rLetters, frac(s * 7.31))); wallBox(F, lm, lm + lw, 0.3, 0.32, ym - lh / 2, ym + lh / 2, C_TRIM, false, false); } RSr[R_rSign]++;
      const bool awning = q * 100 < K.awning;
      if (awning) { const double A = a + 0.05, B = z - 0.05, g = frac(q * 77.7), D = 1.3 + g * 0.4, drop = 0.75, v = 0.28; M->color(shops::light(K.awn[(int)flo(g * 3) % 3])); const P3 A0 = F.at(A, 0, yA), B0 = F.at(B, 0, yA), A1 = F.at(A, D, yA - drop), B1 = F.at(B, D, yA - drop), A2 = F.at(A, D, yA - drop - v), B2 = F.at(B, D, yA - drop - v);
        q4(A1, B1, B0, A0, C_TRIM); q4(A0, B0, B1, A1, C_TRIM); q4(A2, B2, B1, A1, C_TRIM); q4(B2, A2, A1, B1, C_TRIM); P3 e[3] = {A0, A2, A1}, f[3] = {B0, B1, B2}; M->poly(e, 3, C_TRIM); M->poly(f, 3, C_TRIM); RSr[R_rAwning]++; }
      const double dc = (3 * jround((u0 + (a + z) / 2 / bw) / 3) - u0 + 0.5) * bw; if (lv >= detLv) { if (K.out && frac(s * 211.3) * 100 < K.outs) outside(F, K.out, a, z, dc, yF, s, awning); else if (frac(s * 97.1) < 0.3) cellar(F, a, z, dc, yF - (rows[k_] ? 0.25 : lo(hi(b[D_yFloor] - b[D_yg], 0), 0.5)) + 0.13, frac(s * 409.7)); }
      if (lv >= 3) { M->rel(3); M->color(pick(P_rPier, sh(i + 7))); const double dw = 0.7; for (int e = 0; e < 2; e++) { const double b0 = e ? dc + dw : a, b1 = e ? z : dc - dw; if (b1 - b0 > 0.6) { wallBox(F, b0, b1, 0, 0.12, yF - 0.2, yF + 0.6, C_TRIM, true, false); RSr[R_rBulk]++; } } M->rel(2); } }
  }
};

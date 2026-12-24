// The airport and what goes about round it, as they are drawn, written as the renderer's records (pen.h): the paved ground, the airfield's lights, the terminal and its
// parked planes, the radar, the beacon, the windsock, the signs and the fence; the street traffic and a city's traffic lights; the birds, the boats, the plane in the
// circuit and the helicopter. The page's side: src/thingsK.js; the layers: src/gfx/layers/airport.js, airportArea.js, traffic.js, airWater.js.
//   skin     a material of the page's: its numbers, state and pictures, a row of WORDS read from the page once a frame however many things wear it; what
//            differs from the last frame's goes to each that does. A vehicle's paint is a Coat instead (build/coats.h): baked, so it never changes
//   Item     a thing drawn: a mesh in one place (STD: the plain program, by a set of one; BLD: a building's), a run of points, one shape drawn many times
//            (its records an Out, where it moves: traffic.h, movers.h), or a vehicle painted here
//   Things   one layer's: which it is (`what`) says what its frame does beyond that: turns the radar, picks the forms by distance, poses the boats...
// Nothing is sent but what changed: a set's records by their number (Out.ver), a place, a run of points or a light by what was last sent.
#pragma once
#include "build/coats.h"
#include "airfield.h"
#include "movers.h"
namespace game {
struct Par { i8 at, n; i16 pid; };
struct Wears { int m, n; Par par[7]; int pics; i16 pic[6]; bool state; }; // (a skin's material; its parameters: where in the row, how many numbers; its pictures)
enum { SK_STD, SK_MASK, SK_BLEND, SK_LAMP, SK_BLD, SKINS }; // (thingsK.js)
#define STD_ 7, {{0, 4, par::inst_std_low::diffuse}, {4, 3, par::inst_std_low::emissive}, {8, 4, par::inst_std_low::pbr}, {12, 4, par::inst_std_low::uvT}, {16, 4, par::inst_std_low::fl3}, {20, 4, par::inst_std_low::fl}, {24, 4, par::inst_std_low::fl2}}, 3, {par::inst_std_low::map, par::inst_std_low::rmMap, par::inst_std_low::emMap}, true
static const Wears WEARS[SKINS] = {{mat::inst_std_low, STD_}, {mat::inst_std_low_mask, STD_}, {mat::inst_std_low_blend, STD_},
  {mat::lamp_pts_low, 3, {{0, 4, par::lamp_pts_low::pts}, {4, 4, par::lamp_pts_low::pts2}, {8, 3, par::lamp_pts_low::color}}, 1, {par::lamp_pts_low::map}, false},
  {mat::building_low_ddn, 5, {{0, 3, par::building_low::diffuse}, {4, 3, par::building_low::emissive}, {8, 4, par::building_low::bld}, {12, 4, par::building_low::uLit}, {16, 4, par::building_low::uProf}}, 6, {par::building_low::map, par::building_low::tData, par::building_low::tAvg, par::building_low::tFacU, par::building_low::codes, par::building_low::tDmg}, false}};
#undef STD_
static const int WORDS = 48, STATE = 28, PICS = 36, REC4 = 4; // (a row: its parameters; the state: its side, whether it writes and tests depth, its slope and steps, how clear a texel may be; its pictures: a texture and how it's read, each)
static const float HERE[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1}; // (a set of one: a record that leaves it as it is)
struct Worn { u32 mi; i32 skin; };
struct Lists { int n; const float *pos, *nor, *uv, *col; const void* ix; int ni, wide; Box box; }; // (numbers a vertex: 3, 3, 2, 3; col: see plainMesh; ix 0: its corners in order)
enum { ONE, MANY, POINTS_, PAINTED }; // (an item: a mesh; a shape drawn many times; points; a vehicle)
struct Item { i32 kind, form, ver, want; u32 mesh, d; Many many; float r, home[16], at[16]; double mid[3]; build::Drawn v; }; // (form: 0, or the airport's forms it's in, a rig's; home: where it is; at: where it was last put; r: how far a shape reaches from its place; mid: its middle; want: thinned)
// a frame, from the page: whether the layer shows, the clock, the camera (its place, how much nearer its field of view brings things, a pixel's size a metre off, its projection x its view); the wind; the light on a vehicle
// (build/coats.h light); what it is of (Street, Lights, Movers); a rig's lamps: which are lit (0: as they were), their numbers
struct Now { double on, t, eye[3], wide, pix, wind[3], sun[4], dark, flash[2], pv[16], cam, of, lampOn, lampU[5]; };
enum { FIXED, PAPI, RABBIT, RADAR, SOCK, BEACON, AREA, CARS, SIGNALS, BIRDS, BOATS_, RIG }; // (thingsK.js)

struct Things : build::Coats {
  i32 what, which, tick, nBank, runs, nLit, rows, across; Row<i32> skins; Row<Worn> worn; Row<Item> items; float *now, *was, *lit; Row<build::Coat> coats; Row<build::Livery> schemes; Field F; float blink[2][3]; // (blink: the beacon's colours; which: a rig's number; runs: the run of points drawn, or how often the boats had been placed when their table was sent; lit, nLit: the cars' lamps as last sent)

  // ---- skins
  // the page's rows and, after them, whether each item is to be seen as far as the page knows; was: as last worn
  float* bank() {
    const int n = skins.n * WORDS + items.n; if (n > nBank) { const int c = n * 2 + 16; float** B[2] = {&now, &was}; for (float** q : B) { float* p = (float*)halloc(c * 4); memset(p, 0, c * 4); if (nBank) memcpy(p, *q, nBank * 4); hfree(*q); *q = p; } nBank = c; } return now;
  }
  bool seen(int i) const { return now[skins.n * WORDS + i] != 0; }
  // a row's numbers to an instance: those that differ from b's (0: all)
  void give(u32 mi, int kind, const float* a, const float* b) {
    const Wears& W = WEARS[kind]; for (int k = 0; k < W.n; k++) { const Par& q = W.par[k]; if (!b || differ(a + q.at, b + q.at, q.n)) PEN.t.param(mi, q.pid, q.n, a + q.at, q.n); }
    const u32 *p = (const u32*)a + PICS, *o = b ? (const u32*)b + PICS : 0; for (int k = 0; k < W.pics; k++) if (!o || p[k * 2] != o[k * 2] || p[k * 2 + 1] != o[k * 2 + 1]) { if (p[k * 2]) tex(mi, W.pic[k], p[k * 2], p[k * 2 + 1]); else if (kind != SK_BLD) tex(mi, W.pic[k], white, LINEAR); } // (a building's on its way: not drawn till it's there)
    if (W.state && (!b || differ(a + STATE, b + STATE, 6))) { const float* s = a + STATE; state(mi, s[0] == 2 ? 0 : s[0] == 1 ? 2 : 1, s[1] != 0, s[2] != 0, s[3], s[4], kind == SK_MASK ? s[5] : 0); if (b && !s[3] && !s[4] && (b[STATE + 3] || b[STATE + 4])) offset(mi, 0, 0); }
  }
  u32 wearing(int skin) {
    for (int k = 0; skins.p[skin] == SK_BLD && k < worn.n; k++) if (worn.p[k].skin == skin) return worn.p[k].mi; // (one does for all that wear it: no set of its own)
    if (!white) blanks(); const int kind = skins.p[skin]; const u32 m = mi(WEARS[kind].m); float *a = now + skin * WORDS, *b = was + skin * WORDS; bool first = true; for (int k = 0; k < worn.n; k++) first &= worn.p[k].skin != skin; if (first) memcpy(b, a, WORDS * 4); give(m, kind, b, 0);
    if (kind == SK_BLD) { tex(m, par::building_low::inst, zero, NEAREST); put9(m, par::building_low::mapTransform, build::SAME); } worn.push({m, skin}); return m;
  }
  void dress() { for (int k = 0; k < skins.n; k++) { float *a = now + k * WORDS, *b = was + k * WORDS; if (!differ(a, b, WORDS)) continue; for (int i = 0; i < worn.n; i++) if (worn.p[i].skin == k) give(worn.p[i].mi, skins.p[k], a, b); memcpy(b, a, WORDS * 4); } }

  // ---- meshes
  // n numbers one after another, where there are no corners
  static const void* corners(int n, int& w) { w = n > 65535 ? 4 : 2; void* o = anew<u32>(w == 4 ? n : n / 2 + 1); for (int i = 0; i < n; i++) if (w == 4) ((u32*)o)[i] = (u32)i; else ((u16*)o)[i] = (u16)i; return o; }
  // the plain program's (gfx/materials/inst_std_low.mat): colours of its own, all white, or (black) nought
  u32 plainMesh(Lists s, bool black = false) {
    if (!s.ix) { s.ix = corners(s.n, s.wide); s.ni = s.n; } const u32 n = (u32)s.n; const void* c = s.col; if (!c) { u8* q = anew<u8>(n * 4); memset(q, black ? 0 : 255, n * 4); c = q; }
    const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}, s.col ? Attr{CUSTOM0 + 1, 3, F32 | 2, 0, 0, 12} : Attr{CUSTOM0 + 1, 3, U8 | 3, NORM, 0, 4}};
    const Buf B[4] = {{s.pos, n * 12}, {s.nor ? s.nor : azero<float>(s.n * 3), n * 12}, {s.uv ? s.uv : azero<float>(s.n * 2), n * 8}, {c, n * (s.col ? 12 : 4)}}; return mesh(s.n, A, 4, B, 4, s.ix, s.ni, s.box, s.wide);
  }
  int add(int kind, u32 m, u32 d, const float* at) { Item t = {}; t.kind = kind; t.mesh = m; t.d = d; t.ver = -1; memcpy(t.home, at, 64); memcpy(t.at, at, 64); items.push(t); return items.n - 1; }
  How how(int skin, const float* at) const { How w; w.cast = true; w.at = at; if (skins.p[skin] == SK_BLEND) w.order = build::THROUGH; return w; }
  // a mesh in one place
  int single(int skin, const Lists& s, const float* at, bool black) {
    const u32 m = plainMesh(s, black), i = wearing(skin), d = draw(m, i, how(skin, at)); if (skins.p[skin] == SK_BLEND) rank(d, build::THROUGH, 0); const int k = add(ONE, m, d, at); Many& q = items.p[k].many; q.mi = i; q.d = d; q.need(*this, 1, REC4, par::inst_std_low::inst, 1, 1); records(q.set, 0, 1, REC4, HERE); q.count(*this, 1); bounds(q.set, s.box); return k;
  }
  // a shape drawn many times (from, count: its run of the mesh), reaching r from its place
  int many(int skin, u32 m, u32 from, u32 count, double r) { const u32 i = wearing(skin); How w = how(skin, UNIT); w.from = from; w.count = count; const u32 d = draw(m, i, w); if (skins.p[skin] == SK_BLEND) rank(d, build::THROUGH, 0); const int k = add(MANY, m, d, UNIT); Item& t = items.p[k]; t.many.mi = i; t.many.d = d; t.r = (float)r; return k; }
  // where a shape stands, for good: n matrices
  void stands(int item, int n, const float* M, int among) {
    Item& t = items.p[item]; if (n > MOST) n = MOST; float *R = anew<float>(n * 16 + 1), b[6] = {1e30f, 1e30f, 1e30f, -1e30f, -1e30f, -1e30f}; for (int i = 0; i < n; i++) { const float* m = M + i * 16; float* o = R + i * 16; for (int k = 0; k < 3; k++) { for (int e = 0; e < 4; e++) o[k * 4 + e] = m[e * 4 + k]; b[k] = (float)lo(b[k], m[12 + k]); b[3 + k] = (float)hi(b[3 + k], m[12 + k]); } for (int e = 12; e < 16; e++) o[e] = 1; }
    if (n) { Box B = boxOf(b); for (float& h : B.h) h += t.r; t.many.fill(*this, R, n, 0, 0, B, REC4, par::inst_std_low::inst); } if (among) rank(t.d, build::THROUGH, among);
  }
  // several shapes end to end in one mesh, a run of it each; n: each one's vertices and corners
  void shapes(int skin, int k, const i32* n, const float* pos, const float* nor, const float* uv, const u32* ix) {
    int v = 0, c = 0; for (int i = 0; i < k; i++) { v += n[i * 2]; c += n[i * 2 + 1]; } u32* o = anew<u32>(c + 1); for (int i = 0, a = 0, b = 0; i < k; a += n[i * 2], b += n[i * 2 + 1], i++) for (int j = 0; j < n[i * 2 + 1]; j++) o[b + j] = ix[b + j] + (u32)a;
    const u32 m = plainMesh({v, pos, nor, uv, 0, o, c, 4, {{0, 1, 0}, {10, 2, 10}}}); for (int i = 0, b = 0; i < k; b += n[i * 2 + 1], i++) many(skin, m, (u32)b, (u32)n[i * 2 + 1], 0);
  }
  // a building's (kern/town.h's lay-out: gfx/materials/building_low.mat): normals int8, colours 3 bytes, the atlas's 4, its damage's slot
  int building(int skin, const Lists& s, const i8* N, const u8* col, const u8* atl, const u8* dmg, const float* at) {
    const u32 n = (u32)s.n; i16* t = anew<i16>(n * 4 + 1); u8 *c = anew<u8>(n * 4 + 1), *g = azero<u8>(n * 4 + 1);
    for (u32 i = 0; i < n; i++) { const double a[3] = {(double)N[i * 3], (double)N[i * 3 + 1], (double)N[i * 3 + 2]}; double l = hyp3(a[0], a[1], a[2]); if (l == 0) l = 1; const double x = a[0] / l, y = a[1] / l, z = a[2] / l; i16* o = t + i * 4; if (z < -0.99999) { o[0] = 32767; o[1] = o[2] = o[3] = 0; } else { const double w = sq(2 + 2 * z); o[0] = (i16)jround(-y / w * 32767); o[1] = (i16)jround(x / w * 32767); o[2] = 0; o[3] = (i16)jround((1 + z) / w * 32767); }
      memcpy(c + i * 4, col + i * 3, 3); c[i * 4 + 3] = 255; g[i * 4] = dmg[i]; }
    static const Attr A[6] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0, 3, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 4, U8 | 3, 0, 0, 4}, {CUSTOM0 + 2, 5, U8 | 3, 0, 0, 4}};
    const Buf B[6] = {{s.pos, n * 12}, {t, n * 8}, {s.uv, n * 8}, {c, n * 4}, {atl, n * 4}, {g, n * 4}}; int w = s.wide, ni = s.ni; const void* ix = s.ix; if (!ix) { ix = corners(s.n, w); ni = s.n; }
    const u32 m = mesh(s.n, A, 6, B, 6, ix, ni, s.box, w); return add(ONE, m, draw(m, wearing(skin), how(skin, at)), at);
  }
  // lamps, a point each: additive, after what's see-through
  int points(int skin, int n, const float* pos, const float* col, const void* ix, int ni, const float* at) {
    int w = 2; if (!ix) { ix = corners(n, w); ni = n; } static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{pos, (u32)n * 12}, {col, (u32)n * 12}}; const u32 m = mesh(n, A, 2, B, 2, ix, ni, {{0, 0, 0}, {1, 1, 1}}, w, 0);
    How h = how(skin, at); h.cull = false; h.order = build::THROUGH; const u32 d = draw(m, wearing(skin), h); rank(d, build::THROUGH, 1); return add(POINTS_, m, d, at);
  }
  // a vehicle, of n ranges with a place each: a row of the table each, or (alone) one range, posed as a whole. boxes: each range's own, in its place's frame (its pieces culled each by itself), or 0; err: thinned that much for further off, 0: not
  int vehicle(int coat, const painting::Attr* A, const void* ix, int wide, const painting::Range* R, int nr, const double* M, const float* boxes, const Box* round, double err, bool alone, const float* at) {
    if (!white) blanks(); const build::Coat c = coats.p[coat]; S = {}; if (liveried(c)) S = schemes.p[c.livery]; build::Drawn v = {}; v.kind = leanOf(c); v.alone = alone; v.at = alone ? one : table; places = M; box = round; Box all; Stretch* P = boxes ? anew<Stretch>(nr + 1) : 0;
    if (P) { double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < nr; i++) { const double* m = M + i * 16; double q[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int k = 0; k < 8; k++) { double p[3], o[3]; for (int e = 0; e < 3; e++) p[e] = boxes[i * 6 + e + (k >> e & 1) * 3]; painting::tf(m, p[0], p[1], p[2], o); for (int e = 0; e < 3; e++) { q[e] = lo(q[e], o[e]); q[3 + e] = hi(q[3 + e], o[e]); } }
        for (int e = 0; e < 3; e++) { P[i].box[e] = (float)(q[e] - 0.05); P[i].box[3 + e] = (float)(q[3 + e] + 0.05); b[e] = lo(b[e], q[e] - 0.05); b[3 + e] = hi(b[3 + e], q[3 + e] + 0.05); } }
      for (int e = 0; e < 3; e++) { all.c[e] = (float)((b[e] + b[3 + e]) / 2); all.h[e] = (float)((b[3 + e] - b[e]) / 2); } box = &all; }
    double* su = anew<double>(nr * 2 + 1); for (int i = 0; i < nr * 2; i++) su[i] = 1;
    const painting::Out* B = made(v, c, wholeOf(c, alone, false), err, true, [&] { painting::Job* J = azero<painting::Job>(1); J->nr = nr; J->rg = R; J->su = su; memcpy(J->a, A, sizeof J->a); J->ix = ix; J->iw = wide; J->liv = liveried(c) && !A[painting::LIV].p ? M : 0; J->runs = P != 0; return J; });
    const auto cutUp = [&](const build::Bit& b, const i32* run) { if (!b.d) return; Stretch* Q = anew<Stretch>(nr); int m = 0; u32 from = (u32)b.full[0]; for (int i = 0; i < nr; i++) { const u32 k = run ? (u32)run[i] * 3 : (u32)R[i].ic; if (k) { Q[m] = P[i]; Q[m].from = from; Q[m++].count = k; } from += k; } if (m) memcpy(parts(b.d, m, 0, P_CULL), Q, m * sizeof(Stretch)); };
    if (P && nr > 1) { for (int k = 0; B && k < 4; k++) cutUp(v.part[k], B->runF + k * nr); if (!v.sees) cutUp(v.whole, B ? B->runF + 4 * nr : 0); } // (one that's see-through is drawn in its place among the rest, whole)
    box = 0; S = {}; const int k = add(PAINTED, 0, 0, UNIT); Item& t = items.p[k]; t.v = v; memcpy(t.home, at, 64); if (round) for (int e = 0; e < 3; e++) t.mid[e] = round->c[e]; return k;
  }
  // the places the vehicles' ranges stand in: n, as the renderer reads them
  void rowsOf(int n, const float* M) { across = n < build::PER_ROW ? (n ? n : 1) : build::PER_ROW; rows = (n + build::PER_ROW - 1) / build::PER_ROW; if (rows < 1) rows = 1; table = texture(across * 4, rows, RGBA32F); float* q = azero<float>(across * rows * 16); memcpy(q, M, n * 64); texels(table, across * 4, rows, q, (u32)(across * rows * 64)); }

  // ---- a frame
  void stand(Item& t, bool on) {
    const bool moved = on && differ(t.home, t.at, 16); if (moved) memcpy(t.at, t.home, 64); if (t.kind != PAINTED) { show(t.d, on); if (moved) place(t.d, t.home); return; }
    each(t.v, [&](build::Bit& b, bool) { show(b.d, on && b.n > 0); if (moved) place(b.d, t.home); });
  }
  // thinned or not, by how far it is
  void thinned(Item& t, double dist, double pix) { const i32 w = enough(ERR, dist, pix, t.want); if (w == t.want) return; t.want = wantFar = w; range1(t.v.whole); for (build::Bit& b : t.v.part) range1(b); wantFar = 0; }
  static constexpr double ERR = 0.02; // (m: a boat's and the traffic's in the air)
  void stock(Item& t, const Out& o, bool on) {
    const int n = !on ? 0 : o.n < MOST ? o.n : MOST; Many& q = t.many; if (n) { if (n > q.cap) { q.need(*this, n, REC4, par::inst_std_low::inst, 1.3, 16); t.ver = -1; }
      if (t.ver != o.ver) { t.ver = o.ver; records(q.set, 0, n, REC4, o.R); q.count(*this, n); const double r = t.r ? t.r : o.r; Box b; for (int k = 0; k < 3; k++) { b.c[k] = (float)((o.b[k] + o.b[3 + k]) / 2); b.h[k] = (float)((o.b[3 + k] - o.b[k]) / 2 + r); } bounds(q.set, b); } }
    show(t.d, n > 0);
  }
  // the light on a vehicle, now and then: it is only for what of it the lean programs can't draw (its flashing lamps: always)
  void lights(const Now& f) { double s[4]; const bool due = (tick++ & 15) == 0; for (int k = 0; k < 4; k++) s[k] = due ? f.sun[k] : sunWas[k]; light(s, f.dark, f.flash, 0); }
  void run(Item& t, int k, int n) { if (k != runs) { runs = k; range(t.d, (u32)(k * n), (u32)n); } }
  static void planes(const double* m, double* o) { for (int k = 0; k < 6; k++) { const int a = k >> 1; const double s = k & 1 ? 1 : -1; double q[4], l; for (int e = 0; e < 4; e++) q[e] = m[e * 4 + 3] + s * m[e * 4 + a]; l = hyp3(q[0], q[1], q[2]); for (int e = 0; e < 4; e++) *o++ = q[e] / l; } }

  void frame(const Now& f) {
    const bool on = f.on != 0; const V3 eye = {f.eye[0], f.eye[1], f.eye[2]}; bank(); if (what == BEACON && skins.n) memcpy(now, blink[Field::flash(f.t)], 12); dress();
    if (what <= AREA) { // (the first item is the one that does something)
      const int form = what == AREA ? F.forms(eye, f.wide) : 0; for (int i = 0; i < items.n; i++) { Item& t = items.p[i]; bool v = on && seen(i) && (what != AREA || t.form & form);
        if (v && !i && what == RADAR) F.turn(f.t, eye, f.wide, t.home); if (v && !i && what == SOCK) F.blow({f.wind[0], f.wind[1], f.wind[2]}, eye, f.wide, t.home); if (v && what == PAPI) run(t, F.glide(eye), 4); if (v && what == RABBIT) { const int k = Field::run(f.t, rows); if (k < rows) run(t, k, across); else v = false; } stand(t, v); }
      if (on && (what == SOCK || form & AS_PARKED)) lights(f); end(); return; }
    if (what == CARS) cars(*(Street*)(uptr)f.of, on, f); else if (what == SIGNALS) { Lights& L = *(Lights*)(uptr)f.of; for (int i = 0; i < items.n; i++) stock(items.p[i], L.o[i], on); }
    else if (what == BIRDS) stock(items.p[0], ((Street*)(uptr)f.of)->birds, on); else if (what == BOATS_) boats(*(Movers*)(uptr)f.of, on, f); else rig(((Movers*)(uptr)f.of)->R[which], on, f);
    end();
  }
  // the cars: a shape an item in the module's order, the last their contact shadow's; then their lamps, written again as they move
  void cars(Street& s, bool on, const Now& f) {
    const int n = items.n - 1; if (n < 0) return; if (on) { double P[24]; planes(f.pv, P); s.draw(f.cam ? P : 0); } for (int i = 0; i < n; i++) stock(items.p[i], s.out[i < n - 1 ? i : s.nOut - 1], on);
    const int k = on ? s.nLamp : 0; Item& t = items.p[n]; const int most = s.nMove * 4; if (!lit) lit = (float*)halloc(most * 24 + 16);
    if (k && (k != nLit || differ(lit, s.lp, k * 3) || differ(lit + most * 3, s.lc, k * 3))) { again(t.mesh, 0, s.lp, (u32)k * 12); again(t.mesh, 1, s.lc, (u32)k * 12); memcpy(lit, s.lp, k * 12); memcpy(lit + most * 3, s.lc, k * 12); if (k != nLit) range(t.d, 0, (u32)k); nLit = k; } show(t.d, k > 0);
  }
  // the boats: one drawing of them all, a row of the table each; their sails
  void boats(Movers& m, bool on, const Now& f) {
    if (items.n < 2) return; if (on) m.place(); if (on && runs != m.placed) { runs = m.placed; texels(table, across * 4, 1, m.T, (u32)across * 64); } if (on) { thinned(items.p[0], m.nearest({f.eye[0], f.eye[1], f.eye[2]}), f.pix); lights(f); } stand(items.p[0], on); stock(items.p[1], m.sails, on);
  }
  // a rig (movers.h): an item a piece, in its order, then its lamps
  void rig(Rig& r, bool on, const Now& f) {
    if (on) { r.draw({f.eye[0], f.eye[1], f.eye[2]}, f.wide); lights(f); } const int form = !on ? 0 : r.far ? FAR_ : NEAR_;
    for (int i = 0; i < items.n; i++) { Item& t = items.p[i]; const bool v = t.form & form && seen(i); if (v) { const float* m = r.M[i]; memcpy(t.home, m, 64); if (t.kind == PAINTED) { double p[3]; for (int e = 0; e < 3; e++) p[e] = m[e] * t.mid[0] + m[4 + e] * t.mid[1] + m[8 + e] * t.mid[2] + m[12 + e]; thinned(t, hyp3(p[0] - f.eye[0], p[1] - f.eye[1], p[2] - f.eye[2]), f.pix); } } stand(t, v); }
    if (L.n) { float u[5]; for (int k = 0; k < 5; k++) u[k] = (float)f.lampU[k]; lamps(on, (const float*)(uptr)f.lampOn, u, r.M[items.n]); }
  }
  void end_() { for (int k = 0; k < schemes.n; k++) hfree(schemes.p[k].lay); hfree(skins.p); hfree(worn.p); hfree(items.p); hfree(coats.p); hfree(schemes.p); hfree(now); hfree(was); hfree(lit); S = {}; noCoats(); hfree(this); }
};
}

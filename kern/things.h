// The airport and what goes about round it, as they are drawn, written as the renderer's records (pen.h): the paved ground, the airfield's lights, the terminal and its
// parked planes, the radar, the beacon, the windsock, the signs and the fence; the street traffic and a city's traffic lights; the birds, the boats, the plane in the
// circuit and the helicopter; the signs, the bridges, the roads' and the layout's structures, the street's furniture, a wrecked building's debris, the parks and landmarks.
// The page's side: src/thingsK.js, which names the layers.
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
#include "lining.h"
namespace game {
struct Par { i8 at, n; i16 pid; };
struct Wears { int m, n; Par par[7]; int pics; i16 pic[6]; int state; bool alone; }; // (a skin's material; its parameters: where in the row, how many numbers; its pictures; its state: 1 all of it, 2 only how far it's pushed back; alone: an instance each, as a set of records is an instance's)
enum { SK_STD, SK_MASK, SK_BLEND, SK_LAMP, SK_BLD, SK_STRUCT, SK_VCOL, SK_GLOWING, SK_UNLIT, SK_TEX, SK_DET, SK_LINE, SK_CABLE, SK_POST, SK_GLOW, SK_HOLLOW, SKINS }; // (thingsK.js)
#define STD_ 7, {{0, 4, par::inst_std_low::diffuse}, {4, 3, par::inst_std_low::emissive}, {8, 4, par::inst_std_low::pbr}, {12, 4, par::inst_std_low::uvT}, {16, 4, par::inst_std_low::fl3}, {20, 4, par::inst_std_low::fl}, {24, 4, par::inst_std_low::fl2}}, 3, {par::inst_std_low::map, par::inst_std_low::rmMap, par::inst_std_low::emMap}, 1, true
#define STRUCT_ 2, {{0, 4, par::struct_low::albedo}, {4, 4, par::struct_low::emis}}, 0, {}
#define SEEN_ 3, {{0, 4, par::struct_low::albedo}, {4, 4, par::struct_low::emis}, {8, 4, par::struct_low::uvT}}, 1, {par::struct_low::map}, 0, false
static const Wears WEARS[SKINS] = {{mat::inst_std_low, STD_}, {mat::inst_std_low_mask, STD_}, {mat::inst_std_low_blend, STD_},
  {mat::lamp_pts_low, 3, {{0, 4, par::lamp_pts_low::pts}, {4, 4, par::lamp_pts_low::pts2}, {8, 3, par::lamp_pts_low::color}}, 1, {par::lamp_pts_low::map}, 0, false},
  {mat::building_low_ddn, 5, {{0, 3, par::building_low::diffuse}, {4, 3, par::building_low::emissive}, {8, 4, par::building_low::bld}, {12, 4, par::building_low::uLit}, {16, 4, par::building_low::uProf}}, 6, {par::building_low::map, par::building_low::tData, par::building_low::tAvg, par::building_low::tFacU, par::building_low::codes, par::building_low::tDmg}, 0, false},
  {mat::struct_low, STRUCT_, 2, false}, {mat::struct_low_vcol, STRUCT_, 2, false}, {mat::struct_low_vcol_em, STRUCT_, 2, false}, {mat::struct_low_unlit, STRUCT_, 0, false}, {mat::struct_low_tex, SEEN_}, {mat::struct_low_det, SEEN_},
  {mat::struct_low_line, STRUCT_, 0, false}, {mat::struct_low_cable, STRUCT_, 1, false}, {mat::struct_low_inst, STRUCT_, 0, true}, {mat::glow_quad_low, 2, {{0, 4, par::glow_quad_low::pts}, {4, 3, par::glow_quad_low::color}}, 1, {par::glow_quad_low::map}, 2, false},
  {mat::cavity_low, 1, {{0, 4, par::cavity_low::diffuse}}, 0, {}, 0, true}};
#undef STD_
#undef STRUCT_
#undef SEEN_
static const int WORDS = 48, STATE = 28, PICS = 36, REC4 = 4; // (a row: its parameters; the state: its side, whether it writes and tests depth, its slope and steps, how clear a texel may be; its pictures: a texture and how it's read, each)
static const float HERE[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1}; // (a set of one: a record that leaves it as it is)
struct Worn { u32 mi; i32 skin; };
struct Lists { int n; const float *pos, *nor, *uv, *col; const void* ix; int ni, wide; Box box; }; // (numbers a vertex: 3, 3, 2, 3; col: see plainMesh; ix 0: its corners in order)
enum { ONE, MANY, POINTS_, PAINTED, GONE_ }; // (an item: a mesh; a shape drawn many times; points; a vehicle; a place free for another)
// how a structure's mesh is drawn (Things::built). order, rank: -1, the layer's, or its place among the see-through; pad: its own box wider by; round: culled by its box in the world wider by this (under 0: by its own), and past far m;
// square: its triangles in pieces of the ground's squares this wide, unless they come so: P, nP of them, and (nFar corners at farIx, runs: from, count a piece) the form of each drawn from beyond m on
struct Ways { double order, rank, pad, round, far, square, nP, P, nFar, farIx, runs, beyond; };
struct Span { i32 item, levels, k, n[5]; double a[3], b[3], half; }; // (a bridge: how many of its corners each level draws, the line its distance is from, k: the level drawn)
struct Group { i32 id, item[3]; u32 mesh; }; // (a cell's signs)
struct Fallen { i32 id, item; };
struct Item { i32 kind, form, ver, want; u32 mesh, d; Many many; i32 own; float r, home[16], at[16]; double mid[3]; build::Drawn v; }; // (form: 0, or the airport's forms it's in, a rig's; home: where it is; at: where it was last put; r: how far a shape reaches from its place; mid: its middle; want: thinned; own: its mesh and instance go with it)
// a frame, from the page: whether the layer shows, the clock, the camera (its place, how much nearer its field of view brings things, a pixel's size a metre off, its projection x its view); the wind; the light on a vehicle
// (build/coats.h light); what it is of (Street, Lights, Movers); a rig's lamps: which are lit (0: as they were), their numbers; all: nothing left for a later frame
struct Now { double on, t, eye[3], wide, pix, wind[3], sun[4], dark, flash[2], pv[16], cam, of, lampOn, lampU[5], all; };
enum { FIXED, PAPI, RABBIT, RADAR, SOCK, BEACON, AREA, CARS, SIGNALS, BIRDS, BOATS_, RIG, SPANS, SIGNS_, FURN, DEBRIS, LINED }; // (thingsK.js)

struct Things : build::Coats {
  i32 what, which, tick, nBank, runs, nLit, rows, across; Row<i32> skins; Row<Worn> worn; Row<Item> items; float *now, *was, *lit; Row<build::Coat> coats; Row<build::Livery> schemes; Row<i32> spare; Row<Span> spans; Row<Group> groups; Row<Fallen> tops; double reach[8]; i32 nReach; Field F; float blink[2][3]; // (blink: the beacon's colours; which: a rig's number; runs: the run of points drawn, or how often the boats had been placed when their table was sent; lit, nLit: the cars' lamps as last sent)

  // ---- skins
  // the page's rows and, after them, whether each item is to be seen as far as the page knows; was: as last worn
  float* bank() {
    const int n = skins.n * WORDS + items.n; if (n > nBank) { const int c = n * 2 + 16; float** B[2] = {&now, &was}; for (float** q : B) { float* p = (float*)halloc(c * 4); memset(p, 0, c * 4); if (nBank) memcpy(p, *q, nBank * 4); hfree(*q); *q = p; } nBank = c; } return now;
  }
  bool seen(int i) const { return now[skins.n * WORDS + i] != 0; }
  // a row's numbers to an instance: those that differ from b's (0: all)
  void give(u32 mi, int kind, const float* a, const float* b) {
    const Wears& W = WEARS[kind]; for (int k = 0; k < W.n; k++) { const Par& q = W.par[k]; if (!b || differ(a + q.at, b + q.at, q.n)) PEN.t.param(mi, q.pid, q.n, a + q.at, q.n); }
    const u32 *p = (const u32*)a + PICS, *o = b ? (const u32*)b + PICS : 0; for (int k = 0; k < W.pics; k++) if (!o || p[k * 2] != o[k * 2] || p[k * 2 + 1] != o[k * 2 + 1]) { if (p[k * 2]) tex(mi, W.pic[k], p[k * 2], p[k * 2 + 1]); else if (kind != SK_BLD && kind != SK_TEX && kind != SK_DET) tex(mi, W.pic[k], white, LINEAR); } // (a building's on its way: not drawn till it's there)
    if (W.state == 2 && (b ? differ(a + STATE + 3, b + STATE + 3, 2) : a[STATE + 3] || a[STATE + 4])) offset(mi, a[STATE + 3], a[STATE + 4]);
    if (W.state == 1 && (!b || differ(a + STATE, b + STATE, 6))) { const float* s = a + STATE; state(mi, s[0] == 2 ? 0 : s[0] == 1 ? 2 : 1, s[1] != 0, s[2] != 0, s[3], s[4], kind == SK_MASK ? s[5] : 0); if (b && !s[3] && !s[4] && (b[STATE + 3] || b[STATE + 4])) offset(mi, 0, 0); }
  }
  u32 wearing(int skin) {
    for (int k = 0; !WEARS[skins.p[skin]].alone && k < worn.n; k++) if (worn.p[k].skin == skin) return worn.p[k].mi; // (one does for all that wear it: no set of its own)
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
  int add(int kind, u32 m, u32 d, const float* at) { Item t = {}; t.kind = kind; t.mesh = m; t.d = d; t.ver = -1; memcpy(t.home, at, 64); memcpy(t.at, at, 64); if (spare.n) { const int k = spare.p[--spare.n]; items.p[k] = t; return k; } items.push(t); return items.n - 1; }
  How how(int skin, const float* at) const { How w; w.cast = true; w.at = at; if (skins.p[skin] == SK_BLEND) w.order = build::THROUGH; return w; }
  // a mesh in one place
  int single(int skin, const Lists& s, const float* at, bool black) {
    return once(skin, plainMesh(s, black), 0, 0xffffffffu, s.box, at);
  }
  // (a run of a mesh, by a set of one)
  int once(int skin, u32 m, u32 from, u32 count, const Box& b, const float* at) {
    const u32 i = wearing(skin); How w = how(skin, at); w.from = from; w.count = count; const u32 d = draw(m, i, w); if (skins.p[skin] == SK_BLEND) rank(d, build::THROUGH, 0); const int k = add(ONE, m, d, at); Many& q = items.p[k].many; q.mi = i; q.d = d; q.need(*this, 1, REC4, par::inst_std_low::inst, 1, 1); records(q.set, 0, 1, REC4, HERE); q.count(*this, 1); bounds(q.set, b); return k;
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
  // a normal as the building program reads it: a turn from z
  static void faces(double x, double y, double z, i16* o) { double l = hyp3(x, y, z); if (l == 0) l = 1; x /= l; y /= l; z /= l; if (z < -0.99999) { o[0] = 32767; o[1] = o[2] = o[3] = 0; } else { const double w = sq(2 + 2 * z); o[0] = (i16)jround(-y / w * 32767); o[1] = (i16)jround(x / w * 32767); o[2] = 0; o[3] = (i16)jround((1 + z) / w * 32767); } }
  // a building's (kern/town.h's lay-out: gfx/materials/building_low.mat): normals int8, colours 3 bytes, the atlas's 4, its damage's slot
  int building(int skin, const Lists& s, const i8* N, const u8* col, const u8* atl, const u8* dmg, const float* at) {
    const u32 n = (u32)s.n; i16* t = anew<i16>(n * 4 + 1); u8 *c = anew<u8>(n * 4 + 1), *g = azero<u8>(n * 4 + 1);
    for (u32 i = 0; i < n; i++) { faces(N[i * 3], N[i * 3 + 1], N[i * 3 + 2], t + i * 4);
      memcpy(c + i * 4, col + i * 3, 3); c[i * 4 + 3] = 255; g[i * 4] = dmg[i]; }
    int w = s.wide, ni = s.ni; const void* ix = s.ix; if (!ix) { ix = corners(s.n, w); ni = s.n; } return wall(skin, s.n, s.pos, t, s.uv, c, atl, g, ix, ni, w, s.box, at);
  }
  int wall(int skin, int nv, const float* pos, const i16* nor, const float* uv, const u8* col, const u8* atl, const u8* dmg, const void* ix, int ni, int w, const Box& box, const float* at) {
    static const Attr A[6] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0, 3, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 4, U8 | 3, 0, 0, 4}, {CUSTOM0 + 2, 5, U8 | 3, 0, 0, 4}}; const u32 n = (u32)nv;
    const Buf B[6] = {{pos, n * 12}, {nor, n * 8}, {uv, n * 8}, {col, n * 4}, {atl, n * 4}, {dmg, n * 4}}; const u32 m = mesh(nv, A, 6, B, 6, ix, ni, box, w); return add(ONE, m, draw(m, wearing(skin), how(skin, at)), at);
  }
  // lamps, a point each: additive, after what's see-through; col 0: white; round: the box they're culled by in the world, and how far off (0: however far), or 0
  int points(int skin, int n, const float* pos, const float* col, const void* ix, int ni, const float* at, const float* round = 0) {
    int w = 2; if (!col) { float* c = anew<float>(n * 3); for (int i = 0; i < n * 3; i++) c[i] = 1; col = c; } if (!ix) { ix = corners(n, w); ni = n; } static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{pos, (u32)n * 12}, {col, (u32)n * 12}}; const u32 m = mesh(n, A, 2, B, 2, ix, ni, {{0, 0, 0}, {1, 1, 1}}, w, 0);
    How h = how(skin, at); h.cull = false; h.order = build::THROUGH; const u32 d = draw(m, wearing(skin), h); rank(d, build::THROUGH, 1); if (round) within(d, round, round[6]); const int k = add(POINTS_, m, d, at); items.p[k].own = 1; return k;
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

  // ---- structures (gfx/materials/struct_low.mat, glow_quad_low.mat): positions, normals (a glow's: its colours), and (kind) more: 1 where in its picture a corner is, its colour and metalness 2 as numbers, 3 as bytes. prim: 4 triangles, 1 lines
  int built(int skin, const Lists& s, const void* more, int kind, int prim, const float* at, const Ways& w) {
    static const Attr THIRD[4] = {{}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0 + 1, 2, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, U8 | 3, NORM, 0, 4}}; static const u8 WIDE[4] = {0, 8, 16, 4};
    const u32 n = (u32)s.n; const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, THIRD[kind]}; const Buf B[3] = {{s.pos, n * 12}, {s.nor ? s.nor : azero<float>(s.n * 3), n * 12}, {more, n * WIDE[kind]}};
    float b[6] = {(float)INF, (float)INF, (float)INF, -(float)INF, -(float)INF, -(float)INF}; for (u32 i = 0; i < n * 3; i++) { const int e = (int)(i % 3); const float x = s.pos[i]; if (x < b[e]) b[e] = x; if (x > b[e + 3]) b[e + 3] = x; }
    const void* ix = s.ix; int ni = s.ni, wide = s.wide, np = 0; if (!ix) { ix = corners(s.n, wide); ni = s.n; } Stretch* P = 0;
    if (w.nP > 0) { const int k = (int)w.nP, nf = (int)w.nFar; const Stretch* q = (const Stretch*)(uptr)w.P; const i32* run = (const i32*)(uptr)w.runs; P = anew<Stretch>(k * 2); memcpy(P, q, k * sizeof(Stretch)); np = k; // (its far form's corners after its own: the same vertices; the drawing's range is all of them, as the core keeps its pieces to that)
      if (nf) { u8* o = anew<u8>((ni + nf) * wide + 4); memcpy(o, ix, ni * wide); memcpy(o + ni * wide, (const void*)(uptr)w.farIx, nf * wide); ix = o; for (int i = 0; i < k; i++) P[i].count |= 1u << 30; for (int i = 0; i < k; i++) if (run[i * 2 + 1]) { P[np] = q[i]; P[np].from = (u32)(ni + run[i * 2]); P[np++].count = (u32)run[i * 2 + 1] | 2u << 30; } ni += nf; } }
    else if (w.square > 0 && ni) { u32* I = anew<u32>(ni + 4); for (int i = 0; i < ni; i++) I[i] = wide == 4 ? ((const u32*)ix)[i] : ((const u16*)ix)[i]; Vec<::Piece> L; ::pieces(I, s.pos, 0, ni, w.square, L);
      if (L.n > 1) { np = L.n; P = anew<Stretch>(np); for (int i = 0; i < np; i++) { P[i].from = (u32)L[i].off; P[i].count = (u32)L[i].n; for (int e = 0; e < 6; e++) P[i].box[e] = (float)L[i].b[e]; } if (wide == 4) ix = I; else { u16* o = anew<u16>(ni + 1); for (int i = 0; i < ni; i++) o[i] = (u16)I[i]; ix = o; } } }
    Box own; for (int e = 0; e < 3; e++) { own.c[e] = (b[e] + b[e + 3]) / 2; own.h[e] = (b[e + 3] - b[e]) / 2 + (float)w.pad; } const u32 m = mesh(s.n, A, kind ? 3 : 2, B, kind ? 3 : 2, ix, ni, own, wide, prim);
    How h; h.cast = true; h.cull = skins.p[skin] != SK_GLOW; h.at = at; if (w.order >= 0) h.order = (int)w.order; const u32 d = draw(m, wearing(skin), h); if (w.rank >= 0) rank(d, h.order, (int)w.rank);
    if (w.round >= 0) { for (int e = 0; e < 3; e++) { b[e] -= (float)w.round; b[e + 3] += (float)w.round; } within(d, b, (float)w.far); } if (np && w.nFar > 0) memcpy(parts(d, np, 0, P_CULL | P_LEVELS, 0, (float)w.beyond), P, np * sizeof(Stretch)); else if (np > 1) memcpy(parts(d, np, 0, P_CULL), P, np * sizeof(Stretch));
    const int k = add(ONE, m, d, at); items.p[k].own = 1; return k;
  }
  // one shape standing at many places (P: x, y, z, its turn about y), 0.2 m into the ground, in blocks of the ground's squares: those in view and within far[0] m drawn; none past far[1]
  int posts(int skin, u32 m, int n, const float* P, double block, const double* far) {
    struct At { double z, x; i32 k; }; At* A = anew<At>(n + 1); for (int k = 0; k < n; k++) A[k] = {fl(P[k * 4 + 2] / block), fl(P[k * 4] / block), k}; msort(A, n, [](const At& a, const At& b) { return a.z < b.z || (a.z == b.z && (a.x < b.x || (a.x == b.x && a.k < b.k))); });
    struct Run { u32 from, n; float b[6]; }; Vec<Run> R; float *rec = anew<float>(n * 4 + 1), all[6]; if (n > MOST) n = MOST; const auto none = [](float* b) { for (int e = 0; e < 3; e++) { b[e] = (float)INF; b[e + 3] = -(float)INF; } }; none(all);
    for (int j = 0; j < n; j++) { const float* p = P + A[j].k * 4; float* o = rec + j * 4; o[0] = p[0]; o[1] = (float)(p[1] - 0.2); o[2] = p[2]; o[3] = p[3]; if (!j || A[j].x != A[j - 1].x || A[j].z != A[j - 1].z) { Run r = {(u32)j, 0, {}}; none(r.b); R.push(r); } Run& r = R[R.n - 1]; r.n++; float* const both[2] = {r.b, all}; for (float* b : both) for (int e = 0; e < 3; e++) { if (o[e] < b[e]) b[e] = o[e]; if (o[e] > b[e + 3]) b[e + 3] = o[e]; } }
    static const float MORE[6] = {-1.5f, -0.2f, -1.5f, 1.5f, 7.6f, 1.5f}; for (int e = 0; e < 6; e++) { all[e] += MORE[e]; for (int i = 0; i < R.n; i++) R[i].b[e] += MORE[e]; } // (how far one reaches from its foot)
    const u32 i = wearing(skin); How h; h.cast = true; const u32 d = draw(m, i, h); const int k = add(MANY, m, d, UNIT); Many& q = items.p[k].many; q.mi = i; q.d = d; q.need(*this, n, 1, par::struct_low::inst, 1, 1); blocks(q.set, R.p, R.n, (float)far[0]); records(q.set, 0, n, 1, rec); q.count(*this, n); bounds(q.set, boxOf(all)); within(d, all, (float)far[1]); return k;
  }
  // a bridge of the city's (building_low.mat), its corners in steps, four a face; B: its places, its turns, where in the pictures, its colours, its atlas's
  int span(int skin, int n, const void* const* B, const float* own, const float* at, const float* round, const Span& s) {
    static const Attr A[6] = {{POSITION, 0, I16 | 3, 0, 0, 8}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F16 | 1, 0, 0, 4}, {CUSTOM0, 3, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 4, U8 | 3, 0, 0, 4}, {CUSTOM0 + 2, 5, U8 | 3, 0, 0, 4}}; const u32 v = (u32)n; const Buf L[6] = {{B[0], v * 8}, {B[1], v * 8}, {B[2], v * 4}, {B[3], v * 4}, {B[4], v * 4}, {azero<u8>(n * 4), v * 4}};
    const int ni = n / 4 * 6, w = n > 65535 ? 4 : 2; u32* I = anew<u32>(ni + 1); static const u8 Q[6] = {0, 1, 2, 0, 2, 3}; for (int i = 0; i < ni; i++) { const u32 c = (u32)(i / 6 * 4 + Q[i % 6]); if (w == 4) I[i] = c; else ((u16*)I)[i] = (u16)c; }
    const u32 m = mesh(n, A, 6, L, 6, I, ni, boxOf(own), w); How h; h.cast = true; h.at = at; h.count = (u32)s.n[0]; const u32 d = draw(m, wearing(skin), h); within(d, round); const int k = add(ONE, m, d, at); Span q = s; q.item = k; q.k = 0; spans.push(q); return k;
  }
  // a thing drawn only from near to far m off its box in the world (a model's levels, one each: 0, no limit)
  void band(int i, const float* b, double near, double far) { Item& t = items.p[i]; if (t.kind != PAINTED) Kit::band(t.d, b, (float)far, (float)near); else each(t.v, [&](build::Bit& q, bool) { if (q.d) Kit::band(q.d, b, (float)far, (float)near); }); }
  void drop(int i) {
    Item& t = items.p[i]; if (t.kind == GONE_) return; Kit::drop(SET, t.many.set); Kit::drop(DRAW, t.d); if (t.many.mi) { for (int k = 0; k < worn.n; k++) if (worn.p[k].mi == t.many.mi) { worn.p[k] = worn.p[--worn.n]; break; } Kit::drop(MI, t.many.mi); } if (t.own) Kit::drop(MESH, t.mesh); t = {}; t.kind = GONE_; spare.push(i);
  }

  // ---- a frame
  void stand(Item& t, bool on) {
    if (t.kind == GONE_) return; const bool moved = on && differ(t.home, t.at, 16); if (moved) memcpy(t.at, t.home, 64); if (t.kind != PAINTED) { show(t.d, on); if (moved) place(t.d, t.home); return; }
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
      if (on && (what == SOCK || form & AS_PARKED || (what == FIXED && coats.n))) lights(f); end(); return; }
    if (what >= SPANS) { if (what == SPANS) levels(on, eye); else if (what == SIGNS_) signs(*(Signs*)(uptr)f.of, on, f); else if (what == FURN) { const Crowd* C = (const Crowd*)(uptr)f.of; for (int k = 0; k < items.n && k < 3; k++) { Out o = {}; if (C) { const Tile& t = C->furn[k]; o.R = (float*)(uptr)t.at; o.n = (i32)t.n; o.ver = (i32)t.ver; memcpy(o.b, t.box, 48); } stock(items.p[k], o, on && C); } } else if (what == DEBRIS) debris((Wreck*)(uptr)f.of, on); else lined((Lining*)(uptr)f.of, on, f); end(); return; }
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
  // each bridge at the level its distance asks for
  void levels(bool on, V3 eye) {
    for (int i = 0; i < items.n; i++) stand(items.p[i], on && seen(i)); if (!on) return;
    for (int i = 0; i < spans.n; i++) { Span& s = spans.p[i]; if (s.levels < 2) continue; const double dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], l = dx * dx + dz * dz, t = hi(0, lo(1, ((eye.x - s.a[0]) * dx + (eye.z - s.a[2]) * dz) / (l != 0 ? l : 1)));
      const double d = hyp3(s.a[0] + dx * t - eye.x, s.a[1] + (s.b[1] - s.a[1]) * t - eye.y, s.a[2] + dz * t - eye.z) - s.half; int k = 0; for (int r = 0; r < nReach; r++) if (d < reach[r * 2]) k = (int)reach[r * 2 + 1]; if (k != s.k) { s.k = k; range(items.p[s.item].d, 0, (u32)s.n[k]); } }
  }
  // the city's signs (signs.h): what's gone let go of, what's asked for made: the shops' and billboards' as they come, then the streets' about the camera, nearest first, SHARE corners a frame
  static const int SHARE = 8000;
  void signs(Signs& S, bool on, const Now& f) {
    S.step(f.eye[0], f.eye[2]); for (int i = 0; i < groups.n;) { Group& g = groups.p[i]; if (S.wanted(g.id)) { i++; continue; } for (const int k : g.item) if (k >= 0) drop(k); if (g.mesh) Kit::drop(MESH, g.mesh); g = groups.p[--groups.n]; }
    int made = 0; const Signs::Out* o; for (int id; (made < SHARE || f.all || S.pressing()) && (o = S.next(id)); made += o->nv + 1) sign(id, *o); for (int i = 0; i < items.n; i++) stand(items.p[i], on);
  }
  // (a cell's, placed where it was made about: a run of its mesh a skin)
  void sign(int id, const Signs::Out& o) {
    Group g = {id, {-1, -1, -1}, 0}; if (o.nv) { static const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 28}, {CUSTOM0, 0, I8 | 3, NORM, 12, 28}, {UV0, 0, F32 | 1, 0, 16, 28}, {CUSTOM0 + 1, 0, U8 | 3, NORM, 24, 28}}; const Buf B = {o.v, (u32)o.nv * 28}; float all[6], at[16]; memcpy(at, UNIT, 64); at[12] = (float)o.x; at[14] = (float)o.z;
      const auto wider = [](const float* b) { Box x = boxOf(b); for (float& h : x.h) h += 1e-3f; return x; }; for (int e = 0; e < 6; e++) { all[e] = o.box[0][e]; for (int k = 1; k < 3; k++) all[e] = (float)(e < 3 ? lo(all[e], o.box[k][e]) : hi(all[e], o.box[k][e])); }
      g.mesh = mesh(o.nv, A, 4, &B, 1, o.ix, o.ni, wider(all), o.nv > 65535 ? 4 : 2); for (int k = 0; k < 3; k++) if (o.at[k + 1] > o.at[k]) g.item[k] = once(k, g.mesh, (u32)o.at[k], (u32)(o.at[k + 1] - o.at[k]), wider(o.box[k]), at); } groups.push(g);
  }
  // what a building knocked about leaves (wreck.h): an item a kind of record, R_WALL to R_MARK, then the burnt hollows'; the falling tops, made as they come, in the last skin
  void debris(Wreck* K, bool on) {
    on = on && K; if (on) K->draw(); for (int k = 0; k < RECS && k < items.n; k++) stock(items.p[k], on ? K->out[k] : Out{}, on); if (items.n <= RECS) return;
    { Item& t = items.p[RECS]; Many& q = t.many; if (on) { const int v = K->hollows(); if (t.ver != v) { t.ver = v; if (K->nHollow) { q.need(*this, MARKS, 5, par::cavity_low::inst, 1, 1); records(q.set, 0, K->nHollow, 5, K->hrec); q.count(*this, K->nHollow); } } } show(t.d, on && K->nHollow > 0); }
    for (int i = 0; i < tops.n;) { bool here = false; for (int k = 0; on && k < K->nTop; k++) here |= K->top[k].uid == tops.p[i].id; if (here) { i++; continue; } drop(tops.p[i].item); tops.p[i] = tops.p[--tops.n]; }
    for (int k = 0; on && k < K->nTop; k++) { const Top& P = K->top[k]; int i = 0; while (i < tops.n && tops.p[i].id != P.uid) i++; if (i == tops.n) tops.push({P.uid, top(*K, P)}); Item& t = items.p[tops.p[i].item]; Wreck::stands(P, t.home); stand(t, true); }
  }
  // a falling top's mesh: its boxes, the building's facade on their sides, its roof on them, a broken base
  int top(const Wreck& K, const Top& P) {
    const Skin& L = K.H.p[P.id]->s; const int n = P.nb * 24; float *pos = anew<float>(n * 3), *uv = anew<float>(n * 2), b[6] = {(float)INF, (float)INF, (float)INF, -(float)INF, -(float)INF, -(float)INF}; i16* nor = anew<i16>(n * 4); u8 *col = anew<u8>(n * 4), *atl = anew<u8>(n * 4); u16* ix = anew<u16>(P.nb * 36); int v = 0, c = 0; const double bay = L.glass ? 6 : 3, floor = L.glass ? 4 : 3;
    static const i8 F[6][15] = {{-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1, 0, 0, 1}, {1, -1, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 0, 0, -1}, {1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1, 1, 0, 0}, {-1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1, -1, 0, 0}, {-1, 1, 1, 1, 1, 1, 1, 1, -1, -1, 1, -1, 0, 1, 0}, {-1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1, 0, -1, 0}}; // (four corners and the way it faces)
    static const V3 BROKEN = {70 / 255.0, 64 / 255.0, 58 / 255.0};
    for (int q = 0; q < P.nb; q++) { const Slab3& s = P.b[q]; const double W = 2 * s.hl, H = 2 * s.hh, D = 2 * s.hw; for (int k = 0; k < 6; k++) { const i8* f = F[k]; const double u1 = k < 4 ? hi(1, jround((k < 2 ? W : D) / bay)) : W / 3, v1 = k < 4 ? H / floor : D / 3; const V3 C = k < 4 ? L.wall : k == 4 ? L.roof : BROKEN; const int cell = k < 4 ? L.cell : k == 4 ? L.glass ? K.seam : K.asphalt : K.concrete;
      for (int i = 0; i < 6; i++) { static const u8 Q[6] = {0, 1, 2, 0, 2, 3}; ix[c++] = (u16)(v + Q[i]); } for (int i = 0; i < 4; i++, v++) { const double x = f[i * 3] * s.hl, y = f[i * 3 + 1] * s.hh, z = f[i * 3 + 2] * s.hw; float* o = pos + v * 3; o[0] = (float)(s.x + x * s.cu - z * s.cv); o[1] = (float)(s.y + y); o[2] = (float)(s.z + x * s.cv + z * s.cu); for (int e = 0; e < 3; e++) { if (o[e] < b[e]) b[e] = o[e]; if (o[e] > b[e + 3]) b[e + 3] = o[e]; }
        faces((float)(f[12] * s.cu - f[14] * s.cv), f[13], (float)(f[12] * s.cv + f[14] * s.cu), nor + v * 4); uv[v * 2] = (float)(i == 1 || i == 2 ? u1 : 0); uv[v * 2 + 1] = (float)(i > 1 ? v1 : 0); u8 *g = col + v * 4, *a = atl + v * 4; g[0] = (u8)(int)(C.x * 255); g[1] = (u8)(int)(C.y * 255); g[2] = (u8)(int)(C.z * 255); g[3] = 255; a[0] = (u8)cell; a[1] = 77; a[2] = 200; a[3] = 0; } } }
    Box own = boxOf(b); for (float& h : own.h) h += 1e-3f; const int k = wall(skins.n - 1, n, pos, nor, uv, col, atl, azero<u8>(n * 4), ix, c, 2, own, UNIT); items.p[k].own = 1; return k;
  }
  // ---- the layout's retaining walls and railways (lining.h): a skin for each of its parts, in their order. which: the tubes' place in the order (under the ground: after it, so rejected by depth where covered)
  static constexpr double REMERGE = 400, RAILS_FAR = 400, SQUARE = 125; // (a square's joined again at most this often, ms: chunks come one after another; the rails drawn within this, m: a sleeper is half a pixel there; the ground's squares their triangles are culled by)
  int lay(int part, const Course& p) {
    const void* ix = p.ix; int wide = 4; if (p.nv <= 65535) { u16* o = anew<u16>(p.ni + 1); for (int i = 0; i < p.ni; i++) o[i] = (u16)p.ix[i]; ix = o; wide = 2; }
    return built(part, {p.nv, p.pos, p.nor, 0, 0, ix, p.ni, wide, {}}, p.more, part == L_WALL ? 1 : part == L_NEAR ? 3 : 0, 4, UNIT, {part == L_TUBE ? (double)which : -1, -1, 0.5, 0.5, part == L_NEAR ? RAILS_FAR : 0, SQUARE});
  }
  // several chunks' one after another
  int joined(int part, Course* const* L, int n) {
    if (n == 1) return lay(part, *L[0]); Course o = {}; for (int i = 0; i < n; i++) { o.nv += L[i]->nv; o.ni += L[i]->ni; } o.pos = anew<float>(o.nv * 3); o.nor = anew<float>(o.nv * 3); o.ix = anew<u32>(o.ni); if (part == L_WALL) o.more = anew<u8>(o.nv * 8); int v = 0, k = 0;
    for (int i = 0; i < n; i++) { const Course& p = *L[i]; memcpy(o.pos + v * 3, p.pos, p.nv * 12); memcpy(o.nor + v * 3, p.nor, p.nv * 12); if (o.more) memcpy(o.more + v * 8, p.more, p.nv * 8); for (int j = 0; j < p.ni; j++) o.ix[k + j] = p.ix[j] + (u32)v; v += p.nv; k += p.ni; } return lay(part, o);
  }
  void join(Lining& G, Joint& q) {
    Course** L = anew<Course*>(G.c.n + 1); for (int part = L_WALL; part < L_NEAR; part++) { if (!(q.due & (part == L_WALL ? 1 : 2))) continue; if (q.item[part] >= 0) { drop(q.item[part]); q.item[part] = -1; }
      int n = 0; for (int i = 0; i < G.c.n; i++) { Lined& l = G.c.p[i]; if (l.p[part].nv && G.in(l, q) && (part != L_WALL || l.level == 1)) L[n++] = &l.p[part]; } if (part != L_WALL) { if (n) q.item[part] = joined(part, L, n); continue; }
      if (n > 1) q.item[part] = joined(part, L, n); for (int i = 0; i < G.c.n; i++) { Lined& l = G.c.p[i]; if (G.in(l, q)) l.own = n < 2 || l.level != 1; } } q.due = 0;
  }
  // in flight one square's joined a frame, the longest waiting first
  void lined(Lining* G, bool on, const Now& f) {
    if (!G) { for (int i = 0; i < items.n; i++) stand(items.p[i], false); return; } const bool first = runs < 0; if (first) { runs = 0; G->afresh(); } for (int i = 0; i < G->gone.n; i++) drop(G->gone.p[i]); G->gone.n = 0;
    for (;;) { Joint* q = 0; for (int i = 0; i < G->b.n; i++) { Joint& p = G->b.p[i]; if (p.due && f.t - p.at >= REMERGE && (!q || p.at < q->at)) q = &p; } if (!q) break; join(*G, *q); q->at = f.t; if (!first && !f.all) break; }
    const auto there = [&](int part) { return on && ((const u32*)(now + part * WORDS))[PICS] != 0; }; const bool stone = there(L_WALL), bed = there(L_BED); // (their pictures are in)
    for (int i = 0; i < G->c.n; i++) { Lined& l = G->c.p[i]; const Course &w = l.p[L_WALL], &r = l.p[L_NEAR]; const bool mine = w.nv && l.own, rails = r.nv && l.level == 2;
      if (!mine != (l.wall < 0)) { if (mine) l.wall = lay(L_WALL, w); else { drop(l.wall); l.wall = -1; } } if (!rails != (l.near < 0)) { if (rails) l.near = lay(L_NEAR, r); else { drop(l.near); l.near = -1; } } if (l.wall >= 0) stand(items.p[l.wall], stone); if (l.near >= 0) stand(items.p[l.near], on); }
    for (int i = 0; i < G->b.n;) { Joint& p = G->b.p[i]; bool any = p.due != 0; for (int k = 0; k < L_NEAR; k++) if (p.item[k] >= 0) { any = true; stand(items.p[p.item[k]], k == L_WALL ? stone : k == L_BED ? bed : on); } if (any) i++; else { p = G->b.p[G->b.n - 1]; G->b.n--; } }
  }
  void end_() { for (int k = 0; k < schemes.n; k++) hfree(schemes.p[k].lay); hfree(skins.p); hfree(worn.p); hfree(items.p); hfree(coats.p); hfree(schemes.p); hfree(spare.p); hfree(spans.p); hfree(groups.p); hfree(tops.p); hfree(now); hfree(was); hfree(lit); S = {}; noCoats(); hfree(this); }
};
}

// The ground's drawing (game/ARCHITECTURE.md "Draw layers"; set up by scene.h): the terrain, the outer tiles, the roads' ribbons and
// the baked streets, each layer a Land with its own skins and pieces.
//   skins    what a kind of ground is made of: which numbers its parameters are, which textures. The numbers of a layer lie in one bank the page
//            writes each frame from the uniforms they come from; a frame nothing in it changed costs one comparison, and sends nothing
//   coats    a skin in a program: a material instance. Shared by all that wear it; a tile has its own (its maps), a carriageway too (its records)
//   pieces   a drawable each, in sets (a chunk of streets, a block of far ones, a tile, a road's ribbon). A piece of terrain wears the cheapest
//            program that has what its box needs: the tunnels' mouths, the far imagery's edge, a city's paving...
//   ready    a set is drawn once all its textures are in: a chunk's first drawing cuts the ground before it away only then, and what it takes
//            the place of is drawn till then
#pragma once
#include "stream.h"
#include "pen.h"
namespace land {
using namespace game;
enum { NEED_T = 1, NEED_R = 2, NEED_S = 4, NEED_E = 8, NEED_C = 16, ALL = 31 }; // (tunnel mouths, rock bands, terrain shadow, far imagery's edge, city paving)

// ---- the programs. A rung: an output and what it has; a ladder: a terrain family's, cheapest first
struct Rung { i16 out; u8 has; };
struct Ladder { int n; Rung r[5]; };
enum { L_CORE, L_DETAIL, L_TURNED, L_PLAIN, L_PAVED };
#define HAS_M (NEED_C | NEED_E | NEED_T)
#define HAS_S (HAS_M | NEED_S)
static const Ladder LADDERS[] = {
  {5, {{mat::terrain_low_layout_lean_nc, 0}, {mat::terrain_low_layout_lean, NEED_C}, {mat::terrain_low_layout_lean_m, HAS_M}, {mat::terrain_low_layout_lean_s, HAS_S}, {mat::terrain_low_layout_lean_f, ALL}}},
  {4, {{mat::terrain_low_detail_lean, NEED_C}, {mat::terrain_low_detail_lean_m, HAS_M}, {mat::terrain_low_detail_lean_s, HAS_S}, {mat::terrain_low_detail_lean_f, ALL}}},
  {4, {{mat::terrain_low_rot_lean, NEED_C}, {mat::terrain_low_rot_lean_m, HAS_M}, {mat::terrain_low_rot_lean_s, HAS_S}, {mat::terrain_low_rot_lean_f, ALL}}},
  {5, {{mat::terrain_low_lean_nc, 0}, {mat::terrain_low_lean, NEED_C}, {mat::terrain_low_lean_m, HAS_M}, {mat::terrain_low_lean_s, HAS_S}, {mat::terrain_low_lean_f, ALL}}},
  {3, {{mat::terrain_low_rot_pave, NEED_C}, {mat::terrain_low_rot_pave_m, HAS_M}, {mat::terrain_low_rot_pave_s, HAS_S}}}, // (a city's lots, where the tier has them; one with rock bands takes L_TURNED's)
};
#undef HAS_M
#undef HAS_S

// ---- the parameters of a source, in the order scene.h gives a skin's
enum { TERRAIN, STREET, PATH, ROAD };
struct Par { i16 pid, words; };
struct Family { int n; Par p[24]; int pics; i16 pic[6], tables, bits; int fade; }; // (fade: which is uGF, how far a fading chunk is its own look)
#define GROUND_(N) {N::satSun, 3}, {N::satCliff, 4}, {N::satWB, 4}, {N::satHiR, 4}, {N::rockK, 4}, {N::rockSun, 4}, {N::rockRim, 4}, {N::rockCliff, 4}, {N::rockOpt, 4}, {N::rockShd, 4}, {N::rockLit, 4}, {N::rockVeg, 4}, {N::rockFace, 4}, {N::sat, 4}
namespace pt = par::terrain_low; namespace ps = par::street_low; namespace pp = par::path_low; namespace pr = par::road_low;
static const Family FAMILIES[] = {
  {23, {{pt::emissive, 3}, {pt::tTile, 4}, {pt::sTile, 4}, {pt::skipRect, 4}, {pt::tubeBox, 4}, {pt::tubeY, 2}, {pt::satFarR, 4}, {pt::coverR, 3}, {pt::layWin, 4}, GROUND_(pt)}, 6, {pt::albedoTex, pt::normTex, pt::shadowTex, pt::satFar, pt::coverTex, pt::satHi}, pt::gTables, pt::layBits, -1},
  {22, {{ps::emissive, 3}, {ps::rA, 4}, {ps::rB, 4}, {ps::rDash, 4}, {ps::rTint, 3}, {ps::uGF, 1}, {ps::layWin, 4}, {ps::rough, 2}, GROUND_(ps)}, 2, {ps::surfTex, ps::satHi}, ps::gTables, ps::layBits, 5},
  {21, {{pp::emissive, 3}, {pp::pTint, 3}, {pp::gTint, 3}, {pp::pShape, 4}, {pp::rLamp, 1}, {pp::uGF, 1}, {pp::layWin, 4}, GROUND_(pp)}, 3, {pp::pD, pp::gD, pp::satHi}, pp::gTables, pp::layBits, 5},
  {19, {{pr::diffuse, 3}, {pr::emissive, 3}, {pr::uYellow, 1}, {pr::uGF, 1}, {pr::rough, 2}, GROUND_(pr)}, 2, {pr::tDet, pr::satHi}, pr::gTables, -1, 3},
};
#undef GROUND_
enum { T_TILE = 1, T_SAT = 2, T_TUBES = 4, T_TUBE_Y = 5, T_COVER = 7, T_HI = 12, T_ROCK = 13, S_LAMP = 2 }; // (where some are: a terrain skin's, a street's)

// ---- the kinds: a terrain ladder, or an output by day, with the lamps on, on a fading chunk (0: the one by day)
struct KindOf { u8 family; i8 ladder; u8 fades; i16 day, lamp, fade; };
enum Kind { K_CORE, K_DETAIL, K_TURNED, K_PLAIN, K_PAVING, K_BALLAST, K_MARKS, K_WALK, K_TRACK, K_TARMAC, K_WALK_CUT, K_SHOULDER, K_PATH, KINDS_N };
static const KindOf KIND[KINDS_N] = {
  {TERRAIN, L_CORE, 0, 0, 0, 0}, {TERRAIN, L_DETAIL, 0, 0, 0, 0}, {TERRAIN, L_TURNED, 0, 0, 0, 0}, {TERRAIN, L_PLAIN, 0, 0, 0, 0},
  {ROAD, -1, 1, mat::road_low_vl, 0, mat::road_low_vl_fade}, {ROAD, -1, 0, mat::road_low_vl, 0, 0}, {ROAD, -1, 1, mat::road_low_marks_vl, 0, 0}, // (the carriageway: one output for every fade step)
  {STREET, -1, 1, mat::street_low_walk_lean, mat::street_low_walk_lean_lamp, mat::street_low_walk_lean_fade}, {PATH, -1, 1, mat::path_low_fade, 0, 0},
  {STREET, -1, 0, mat::street_low_tarmac_vl, mat::street_low_tarmac_vl_lamp, 0}, {STREET, -1, 0, mat::street_low_walk_lean_cut, mat::street_low_walk_lean_lamp_cut, 0}, {STREET, -1, 0, mat::street_low_shoulder_vl, 0, 0}, {PATH, -1, 0, mat::path_low_vl, 0, 0},
};

struct Skin { i32 kind, both, paved, band, num[24], pic[6]; float slope, step; }; // (both: both its sides drawn; paved: a city's lots; band: where its rock bands are in the bank; num, pic: which of the bank's each parameter and texture is, -1 not sent; slope, step: nearer the camera by)
struct Coat { u8 used, own, ok; i16 skin, out, step; u32 mi; Look* l; float tile[3]; u32 maps[2], rec; struct { u32 tex, how; } has[9]; }; // (own: one drawable set's. tile: its corner and side, maps: its own; rec: the markings' records; has: the textures bound)
struct Bit { u32 id; i32 set, next, coat; i16 skin; u8 used, need; float b[6]; };
struct Set { i32 first, *of, nof, k, geo, step, core; u8 used, kind, ready, hide, old, leave; u32 mesh[4], tex[2]; double b[4]; }; // (of: a block's chunks; k: its chunk, or its block's name)
enum { SET_FINE = 0, SET_BLOCK = 1, SET_OTHER = 2 };
struct Geo { i32 set, from, count, on; float b[6]; }; // (a mesh the page rewrites as the camera moves: what the page says of it each frame)
struct Core { i32 n, m, i0, j0, left; u32 key; }; // (a square of the core terrain: its corners a side, where its first stands in the grid, its triangles left and what covered it when they were last picked)
struct Table { u32 tex; i32 band; };
enum { TUBES_AT = 0, BITS_AT = 48, BIT_TEX = 128, FREE_AT = BITS_AT + BIT_TEX, BANDS = 24 }; // (the bank's first: the tunnels' two rows of 24, the streets' window of bits as halves of words)
enum : u32 { WHITE = 0xffffffff };
static inline Box padded(const float* b) { Box o; if (!(b[3] >= b[0])) return {{0, -1e4f, 0}, {1, 1, 1}}; o = boxOf(b); for (float& h : o.h) h += 1; return o; }
static inline void nil(float* b) { for (int k = 0; k < 3; k++) { b[k] = (float)INF; b[k + 3] = (float)-INF; } }
static inline void grow(float* b, const float* a) { for (int k = 0; k < 3; k++) { if (a[k] < b[k]) b[k] = a[k]; if (a[k + 3] > b[k + 3]) b[k + 3] = a[k + 3]; } }

struct Land : Kit {
  Stream* s; float *now, *was; i32 nums, pics, paving, ani, first, ver, nn, skirt, *fine; u32 paveTex, white, zero, bits8; // (skirt: the streets' skirts' set; nums: vec4s in the bank, pics: {texture, sampler} after them; paving: the lots' paving is on; ani: log2 of the kit's anisotropy)
  Row<Skin> skins; Row<Coat> coats; Row<Bit> p; Row<Set> g; Row<Geo> geos, geoWas; Row<Table> tabs; Row<Core> cores; Row<i32> held, marks; double half, step; i32* block; i32 street[10]; double reach[4]; // (street: the baked streets' skins, streets.h; reach: how far a ribbon is drawn, a pavement, a kerb, and a tile's own half diagonal on top)

  void open(Stream* st, int n, int np, int log2) { s = st; nums = n; pics = np; ani = log2; ver = skirt = -1; first = 1; const int w = n * 4 + np * 2; now = (float*)halloc(w * 8); was = now + w; memset(now, 0, w * 8); if (s) { nn = s->n * s->n; fine = (i32*)halloc(nn * 8); block = fine + nn; memset(fine, 255, nn * 8); } }
  const float* num(const Skin& k, int i) const { return now + k.num[i] * 4; }
  const u32* pic(int i) const { return (const u32*)(now + nums * 4 + i * 2); }
  template <class T> static int slot(Row<T>& r) { int i = 0; while (i < r.n && r.p[i].used) i++; if (i == r.n) { T z; memset(&z, 0, sizeof z); r.push(z); } else memset(&r.p[i], 0, sizeof(T)); r.p[i].used = 1; return i; }

  // ---- what the materials read besides numbers
  // the tunnels and a place's rock bands (pen.h rockTable), the streets' window (8 x 1): textures, written when what is in them changes
  void fill(u32 tex, const float* a, int na, const float* b, int nb, int w, int h) { float* d = anew<float>((na + nb) * 4); memcpy(d, a, na * 16); if (nb) memcpy(d + na * 4, b, nb * 16); texels(tex, w, h, d, (u32)(na + nb) * 16); }
  void table(const Table& t, bool all = true) { float* d = anew<float>((48 + BANDS) * 4); memcpy(d, now + TUBES_AT * 4, 48 * 16); memcpy(d + 48 * 4, now + t.band * 4, BANDS * 16); rockTable(t.tex, d, all); }
  u32 tables(int band) { for (int i = 0; i < tabs.n; i++) if (tabs.p[i].band == band) return tabs.p[i].tex; const Table t = {rockTexture(), band}; table(t); tabs.push(t); return t.tex; }
  u32 window() { if (!bits8) { bits8 = texture(BIT_TEX, 1, RGBA32F); fill(bits8, now + BITS_AT * 4, BIT_TEX, 0, 0, BIT_TEX, 1); } return bits8; }
  u32 dot(u32& t, int format, const void* d, u32 bytes) { if (!t) { t = texture(1, 1, format); texels(t, 1, 1, d, bytes); } return t; }
  void written() { // (the bank changed: the tables of what did)
    auto moved = [&](int at, int n) { return differ(now + at * 4, was + at * 4, n * 4); }; const bool tubes = moved(TUBES_AT, 48);
    for (int i = 0; i < tabs.n; i++) { const bool rock = moved(tabs.p[i].band, BANDS); if (tubes || rock) table(tabs.p[i], rock); }
    if (bits8 && moved(BITS_AT, BIT_TEX)) fill(bits8, now + BITS_AT * 4, BIT_TEX, 0, 0, BIT_TEX, 1);
  }

  // ---- coats
  int make(int skin, int out, int step, bool own, const float* tile = 0, const u32* maps = 0, u32 rec = 0) {
    const int i = slot(coats); Coat& c = coats.p[i]; c.skin = (i16)skin; c.out = (i16)out; c.step = (i16)step; c.own = own; c.rec = rec; if (tile) memcpy(c.tile, tile, 12); if (maps) memcpy(c.maps, maps, 8);
    const Skin& k = skins.p[skin]; const Family& F = FAMILIES[KIND[k.kind].family]; c.mi = mi(out); if (k.both) bothSides(c.mi); else if (k.slope || k.step) offset(c.mi, k.slope, k.step);
    Ent e[24]; int n = 0; for (int q = 0; q < F.n; q++) if (k.num[q] >= 0) { i32 src = k.num[q] * 4; if (q == F.fade) src = ~0; if (tile && q == T_TILE) src = ~0; if (tile && q == T_SAT) src = ~4; e[n++] = {F.p[q].pid, F.p[q].words, F.p[q].words, src}; }
    c.l = newLook(c.mi, e, n, 8); dress(c); return i;
  }
  void bind(Coat& c, int k, int pid, u32 tex, u32 how) { if (c.has[k].tex == tex && c.has[k].how == how) return; Kit::tex(c.mi, pid, tex, how); c.has[k] = {tex, how}; }
  // its numbers and textures as they are now, what differs sent; ok: it has all its textures
  void dress(Coat& c) {
    const Skin& k = skins.p[c.skin]; const KindOf& K = KIND[k.kind]; const Family& F = FAMILIES[K.family]; float* o = c.l->own;
    if (F.fade >= 0) o[0] = K.fades && c.step < FSTEPS ? (float)c.step / FSTEPS : num(k, F.fade)[0];
    if (c.tile[2] > 0) { const float *t = num(k, T_TILE), *u = num(k, T_SAT); memcpy(o, c.tile, 12); o[3] = t[3]; memcpy(o + 4, c.tile, 12); o[7] = u[3]; }
    c.l->send(PEN.t, now); c.ok = 1; const u32 fine = MIPS | aniso(ani < 3 ? ani : 3);
    for (int q = 0; q < F.pics; q++) {
      if (q < 2 && c.maps[q]) { bind(c, q, F.pic[q], c.maps[q], fine); continue; }
      const u32* t = pic(k.pic[q]); if (t[0] == WHITE) { static const u32 W = 0xffffffff; bind(c, q, F.pic[q], dot(white, RGBA8, &W, 4), LINEAR); } else if (t[0]) bind(c, q, F.pic[q], t[0], t[1]); else c.ok = 0;
    }
    bind(c, 6, F.tables, tables(k.band), NEAREST); if (F.bits >= 0 && k.num[K.family == TERRAIN ? 8 : 6] >= 0) bind(c, 7, F.bits, window(), NEAREST);
    if (K.family == ROAD) { static const float Z[4] = {0, 0, 0, 0}; bind(c, 8, pr::roadRec, c.rec ? c.rec : dot(zero, RGBA32F, Z, 16), NEAREST); }
    if (c.out == mat::terrain_low_rot_pave || c.out == mat::terrain_low_rot_pave_m || c.out == mat::terrain_low_rot_pave_s) bind(c, 8, pt::paveA, paveTex, MIPS | REPEAT | aniso(ani));
  }
  void shed(int i) { Coat& c = coats.p[i]; Kit::drop(MI, c.mi); hfree(c.l); c.l = 0; c.used = 0; }

  // which features the ground at a box needs, seen in a skin: each test is the program's own condition, taken over the box
  int need(int skin, const float* b) const {
    const Skin& k = skins.p[skin]; if (KIND[k.kind].ladder < 0) return 0; const float *m = num(k, T_TUBES), *y = num(k, T_TUBE_Y), *h = num(k, T_HI), *c = num(k, T_COVER); int n = 0;
    if (num(k, T_SAT)[3] > 0 && b[0] < m[2] && b[3] > m[0] && b[2] < m[3] && b[5] > m[1] && b[1] < y[1] && b[4] > y[0]) n |= NEED_T;
    if (num(k, T_ROCK)[3] > 0) n |= NEED_R; if (num(k, T_TILE)[3] > 0) n |= NEED_S;
    if (!(h[2] > 0) || b[0] < h[0] + 0.01 / h[2] || b[3] > h[0] + 0.99 / h[2] || b[2] < h[1] + 0.01 / h[2] || b[5] > h[1] + 0.99 / h[2]) n |= NEED_E; // (its uv 1% inside every edge)
    if (c[2] > 0 && b[0] < c[0] + 1 / (double)c[2] && b[3] > c[0] && b[2] < c[1] + 1 / (double)c[2] && b[5] > c[1]) n |= NEED_C;
    return n;
  }
  int outOf(int skin, int step, int need) const {
    const Skin& k = skins.p[skin]; const KindOf& K = KIND[k.kind];
    if (K.ladder >= 0) { const Ladder& L = LADDERS[k.paved && paving && paveTex && !(need & NEED_R) ? L_PAVED : K.ladder]; for (int i = 0; i < L.n; i++) if (!(need & ~L.r[i].has)) return L.r[i].out; return L.r[L.n - 1].out; }
    if (K.fades && K.fade && step < FSTEPS) return K.fade; if (K.lamp && num(k, S_LAMP)[3] > 0) return K.lamp; return K.day;
  }
  // a piece's coat: its box, the fade and the lamps now. One of its own is made again in the other program, its maps kept
  void pick(Bit& q) {
    q.need = (u8)need(q.skin, q.b); const KindOf& K = KIND[skins.p[q.skin].kind]; const int step = K.fades ? g.p[q.set].step : FSTEPS, out = outOf(q.skin, step, q.need);
    if (q.coat >= 0) { Coat& c = coats.p[q.coat]; if (c.own && K.family == ROAD) { if (c.step != step) { c.step = (i16)step; dress(c); } return; } if (c.out == out && c.step == step) return; }
    int to = -1; const int old = q.coat; const bool own = old >= 0 && coats.p[old].own;
    if (own) { const Coat c = coats.p[old]; to = make(q.skin, out, step, true, c.tile, c.maps, c.rec); } else to = shared(q.skin, out, step);
    q.coat = to; if (q.id) { wear(q.id, coats.p[to].mi); if (own) shed(old); }
  }
  int shared(int skin, int out, int step) { for (int i = 0; i < coats.n; i++) { const Coat& c = coats.p[i]; if (c.used && !c.own && c.skin == skin && c.out == out && c.step == step) return i; } return make(skin, out, step, false); }

  // ---- sets and pieces
  int set(int kind, int k) { const int i = slot(g); Set& q = g.p[i]; q.kind = (u8)kind; q.first = q.geo = -1; q.k = k; q.step = kind == SET_FINE ? s->p[k].fstep : FSTEPS; if (kind == SET_FINE) fine[k] = i; return i; }
  // a drawable of a mesh in a skin, its box b (what its program is picked by); coat: one of its own, or -1
  int add(int st, int skin, u32 mesh, const float* b, How w = How(), int coat = -1) {
    const int i = slot(p); Bit& q = p.p[i]; q.set = st; q.skin = (i16)skin; q.coat = coat; memcpy(q.b, b, 24); q.next = g.p[st].first; g.p[st].first = i; if (coat < 0) pick(q); else q.need = (u8)need(skin, b); q.id = draw(mesh, coats.p[q.coat].mi, w); return i;
  }
  void free(int st) {
    Set& q = g.p[st]; if (!q.used) return; for (int i = q.first; i >= 0; i = p.p[i].next) { Bit& t = p.p[i]; Kit::drop(DRAW, t.id); if (coats.p[t.coat].own) shedLast(i); t.used = 0; } for (u32 t : q.tex) Kit::drop(TEX, t); for (u32 m : q.mesh) Kit::drop(MESH, m);
    if (q.geo >= 0) geos.p[q.geo].set = -1; hfree(q.of); q.of = 0; if (q.kind == SET_FINE && fine[q.k] == st) fine[q.k] = -1; if (q.kind == SET_BLOCK) for (int i = 0; i < nn; i++) if (block[i] == st) block[i] = -1; q.used = 0;
  }
  // (a coat of a set's own goes with the last of its drawables)
  void shedLast(int i) { const int c = p.p[i].coat; for (int a = p.p[i].next; a >= 0; a = p.p[a].next) if (p.p[a].coat == c) return; shed(c); }
  // a block's chunks; the one before is drawn till each of those is ready elsewhere
  void chunks(int st, const i32* k, int n) { Set& q = g.p[st]; q.of = (i32*)halloc(n * 4 + 4); memcpy(q.of, k, n * 4); q.nof = n; for (int i = 0; i < n; i++) block[k[i]] = st; }
  void retire(int st) { g.p[st].old = 1; for (int i = 0; i < nn; i++) if (block[i] == st) block[i] = -1; }
  bool ready(int k) const { const int i = s->p[k].shown == FINE ? fine[k] : block[k]; return i >= 0 && g.p[i].ready && !(g.p[i].kind == SET_FINE && g.p[i].leave); }
  void hold(int k) { for (int i = 0; i < held.n; i++) if (held.p[i] == k) return; held.push(k); }
  void unhold(int k) { for (int i = 0; i < held.n; i++) if (held.p[i] == k) { held.cut(i); return; } }

  // ---- a mesh of the place's that it rewrites in place: positions, normals (or 0), its indices
  static void span(const float* pos, int n, float* b) { nil(b); for (int i = 0; i < n * 3; i += 3) for (int k = 0; k < 3; k++) { const float v = pos[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } }
  int geo(int skin, int n, const float* pos, const float* nrm, const void* ix, int nix, bool wide, bool cull) {
    float b[6]; span(pos, n, b); const int st = set(SET_OTHER, 0); const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{pos, (u32)n * 12}, {nrm, (u32)n * 12}}; const int nb = nrm ? 2 : 1;
    const u32 m = g.p[st].mesh[0] = mesh(n, A, nb, B, nb, ix, nix, padded(b), wide ? 4 : 2); How w; w.cull = cull; add(st, skin, m, b, w);
    Geo q = {st, 0, -1, 0, {}}; memcpy(q.b, b, 24); g.p[st].geo = geos.n; geos.push(q); geoWas.push(q); return g.p[st].geo;
  }
  void rewrite(int i, int buf, const void* d, u32 bytes) { if (!buf) span((const float*)d, (int)(bytes / 12), geos.p[i].b); again(g.p[geos.p[i].set].mesh[0], buf, d, bytes); }
  // ---- the core terrain: heights H, N + 1 a side, step apart from -at, cut into K x K squares (each culled by itself; the points along an edge are in both,
  // so they meet). Which way it faces is its material's own map. The streets' ground takes its place where that is drawn: a square wholly under it is
  // hidden, of the others the cells under it are left out
  void core(int skin, const float* H, int N, double at, double cell, int K) {
    half = at; step = cell; auto cut = [&](int k) { return (int)jround((double)(k * N) / K); };
    for (int cj = 0; cj < K; cj++) for (int ci = 0; ci < K; ci++) {
      const int i0 = cut(ci), j0 = cut(cj), n = cut(ci + 1) - i0 + 1, m = cut(cj + 1) - j0 + 1; float* P = anew<float>(n * m * 3); float* o = P;
      for (int j = 0; j < m; j++) for (int i = 0; i < n; i++, o += 3) { o[0] = line(i0 + i); o[1] = H[(j0 + j) * (N + 1) + i0 + i]; o[2] = line(j0 + j); }
      u16* I = anew<u16>((n - 1) * (m - 1) * 6); u16* q = I; for (int j = 0; j < m - 1; j++) for (int i = 0; i < n - 1; i++) q = two(q, j * n + i, n);
      float b[6]; span(P, n * m, b); const int st = set(SET_OTHER, 0); const Attr A = {POSITION, 0, F32 | 2, 0, 0, 12}; const Buf B = {P, (u32)(n * m) * 12};
      const u32 id = g.p[st].mesh[0] = mesh(n * m, &A, 1, &B, 1, I, (int)(q - I), padded(b)); add(st, skin, id, b); const Core c = {n, m, i0, j0, 1, 0}; cores.push(c); g.p[st].core = cores.n;
    }
  }
  float line(int i) const { return (float)(i * step - half); }
  static u16* two(u16* q, int a, int n) { const u16 A = (u16)a, B = (u16)(a + n), D = (u16)(a + 1); q[0] = A; q[1] = B; q[2] = D; q[3] = B; q[4] = (u16)(B + 1); q[5] = D; return q + 6; }
  // what of a core square is drawn, the covered ground having changed
  void trim(Set& q) {
    Core& c = cores.p[q.core - 1]; Bit& t = p.p[q.first]; q.hide = s->covered(t.b[0], t.b[2], t.b[3], t.b[5]); if (q.hide) return;
    const u32 key = s->print(t.b[0], t.b[2], t.b[3], t.b[5]); const bool any = key != 0;
    if (key == c.key) { q.hide = !c.left; return; } c.key = key; u16* I = anew<u16>((c.n - 1) * (c.m - 1) * 6); u16* o = I;
    for (int j = 0; j < c.m - 1; j++) for (int i = 0; i < c.n - 1; i++) if (!any || !s->covered(line(c.i0 + i), line(c.j0 + j), line(c.i0 + i + 1), line(c.j0 + j + 1))) o = two(o, j * c.n + i, c.n);
    const int n = (int)(o - I); c.left = n; q.hide = !n; if (n) { again(q.mesh[0], 0xff, I, (u32)n * 2); range(t.id, 0, (u32)n); }
  }
  // ---- an outer tile: its heights, s points a side; its maps of side w; at: its square's corner and side
  int tile(int skin, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) {
    const int st = set(SET_OTHER, 0), n = s * s + 4 * s, l = s - 1, nix = l * l * 6 + 4 * l * 12; const double step = at[2] / l; float *P = anew<float>(n * 3), *o = P, b[6]; auto edge = [&](int e, int k) { return e == 0 ? k : e == 1 ? l * s + k : e == 2 ? k * s : k * s + l; };
    for (int j = 0; j < s; j++) for (int i = 0; i < s; i++, o += 3) { o[0] = (float)(at[0] + i * step); o[1] = H[j * s + i]; o[2] = (float)(at[1] + j * step); }
    for (int e = 0; e < 4; e++) for (int k = 0; k < s; k++, o += 3) { const float* q = P + edge(e, k) * 3; o[0] = q[0]; o[1] = q[1] - 60; o[2] = q[2]; } // (a curtain down from each edge, against the cracks between tiles of different detail, and the core)
    u32* I = anew<u32>(nix); u32* e3 = I; auto tri = [&](int a, int c, int d) { *e3++ = (u32)a; *e3++ = (u32)c; *e3++ = (u32)d; }; for (int j = 0; j < l; j++) for (int i = 0; i < l; i++) { const int a = j * s + i; tri(a, a + s, a + 1); tri(a + s, a + s + 1, a + 1); } // (split as ground.js sampleTile reads it)
    for (int e = 0; e < 4; e++) for (int k = 0; k < l; k++) { const int t0 = edge(e, k), t1 = edge(e, k + 1), s0 = s * s + e * s + k, s1 = s0 + 1; tri(t0, s0, t1); tri(t1, s0, s1); tri(t0, t1, s0); tri(t1, s1, s0); }
    const bool wide = n > 65535; if (!wide) { u16* t = (u16*)I; for (int k = 0; k < nix; k++) t[k] = (u16)I[k]; } span(P, n, b);
    const Attr A = {POSITION, 0, F32 | 2, 0, 0, 12}; const Buf B = {P, (u32)n * 12}; const u32 m = mesh(n, &A, 1, &B, 1, I, nix, padded(b), wide ? 4 : 2); u32 t[2]; const void* d[2] = {alb, nor};
    for (int k = 0; k < 2; k++) { t[k] = texture(w, w, k ? RGBA8 : SRGBA8, levels(w)); texels(t[k], w, w, d[k], (u32)(w * w) * 4); mips(t[k]); }
    Set& q = g.p[st]; q.mesh[0] = m; memcpy(q.tex, t, 8); q.b[0] = at[0]; q.b[1] = at[1]; q.b[2] = at[0] + at[2]; q.b[3] = at[1] + at[2]; q.hide = 2;
    add(st, skin, m, b, How(), make(skin, outOf(skin, FSTEPS, need(skin, b)), FSTEPS, true, own, t)); return st;
  }
  // a layer let go of while its place stays: the tiles' meshes and maps kept (their arrays went as they were sent), all that wears a material dropped; and back
  void rest() { parked = 0; for (int i = 0; i < p.n; i++) { Bit& q = p.p[i]; if (q.used) { Kit::drop(DRAW, q.id); q.id = 0; } } for (int i = 0; i < coats.n; i++) { Coat& c = coats.p[i]; if (c.used) { Kit::drop(MI, c.mi); c.mi = 0; } } }
  void wake() {
    for (int i = 0; i < p.n; i++) { Bit& q = p.p[i]; if (!q.used) continue; const Coat c = coats.p[q.coat]; if (!c.own) continue; hfree(c.l); coats.p[q.coat].used = 0; q.coat = make(q.skin, c.out, c.step, true, c.tile, c.maps, c.rec); q.id = draw(g.p[q.set].mesh[0], coats.p[q.coat].mi); }
  }
  // ---- a road's ribbon: position, normal (0: up), uv, which way it is (3), how it joins (4), any but the first missing. split: where a pavement's
  // kerbs start in its indices (0: none); a skirt (K_CORE) has positions only; far: 0 seen from however far; at: where it stands; laid: its box, for one not drawn while the streets drawn cover all of it (they cut it away; as a tile, frame())
  int ribbon(int skin, int n, const float* const* a, const void* ix, int nix, bool wide, const float* b, int split, bool far, const float* at, const double* laid = 0) {
    const int st = set(SET_OTHER, 0), kind = skins.p[skin].kind; if (laid && s) { Set& q = g.p[st]; q.b[0] = laid[0]; q.b[1] = laid[2]; q.b[2] = laid[3]; q.b[3] = laid[5]; q.hide = 2; } static const u8 SIZE[5] = {3, 3, 2, 3, 4}, TO[5] = {POSITION, CUSTOM0, UV0, CUSTOM0 + 1, CUSTOM0 + 2}; Attr A[5]; Buf B[5]; const int nb = kind == K_CORE ? 1 : 5;
    for (int k = 0; k < nb; k++) { const float* d = a[k]; if (!d) { float* z = azero<float>(n * SIZE[k]); if (k == 1) for (int i = 0; i < n; i++) z[i * 3 + 1] = 1; d = z; } A[k] = {TO[k], (u8)k, (u8)(F32 | (SIZE[k] - 1)), 0, 0, SIZE[k] * 4u}; B[k] = {d, (u32)(n * SIZE[k]) * 4}; }
    const u32 m = g.p[st].mesh[0] = mesh(n, A, nb, B, nb, ix, nix, padded(b), wide ? 4 : 2); How w; w.order = order + 1; if (at) w.at = at;
    auto put = [&](u32 from, u32 count, double d) { w.from = from; w.count = count; const int i = add(st, skin, m, b, w); within(p.p[i].id, b, far ? (float)(d + reach[3]) : 0); };
    const double D = reach[0]; if (kind == K_WALK_CUT && split > 0 && split < nix) { put(0, (u32)split, lo(D, reach[1])); put((u32)split, (u32)(nix - split), lo(D, reach[2])); } else put(0, (u32)nix, kind == K_WALK_CUT ? lo(D, reach[1]) : D); return st;
  }

  // ---- a frame: what changed sent, what to show, whose first drawing is in (marks), which sets go
  int frame(bool on, int pavingNow) {
    marks.n = 0; const int w = nums * 4 + pics * 2; const bool all = first || pavingNow != paving || differ(now, was, w);
    if (all) { paving = pavingNow; written(); for (int i = 0; i < coats.n; i++) if (coats.p[i].used) dress(coats.p[i]); memcpy(was, now, w * 4); first = 0; }
    const bool cut = s && s->ver != ver; if (cut) ver = s->ver;
    for (int i = 0; i < g.n; i++) {
      Set& q = g.p[i]; if (!q.used) continue; bool again = all;
      if (q.kind == SET_FINE && s->p[q.k].shown == FINE && s->p[q.k].fstep != q.step) { q.step = s->p[q.k].fstep; again = true; }
      if (q.core) { if (cut) trim(q); } else if (q.kind == SET_OTHER && (cut || q.hide == 2)) q.hide = s && q.b[2] > q.b[0] && s->covered(q.b[0], q.b[1], q.b[2], q.b[3]);
      if (q.geo >= 0) {
        const Geo& a = geos.p[q.geo]; Geo& o = geoWas.p[q.geo]; Bit& t = p.p[q.first]; q.hide = !a.on; if (differ(a.b, o.b, 6)) { memcpy(t.b, a.b, 24); again = true; }
        if (a.from != o.from || a.count != o.count) range(t.id, (u32)a.from, (u32)a.count); o = a;
      }
      bool in = true; for (int a = q.first; a >= 0; a = p.p[a].next) { if (again) pick(p.p[a]); const Bit& t = p.p[a]; const bool ok = coats.p[t.coat].ok; in = in && ok; show(t.id, on && ok && !q.hide); }
      q.ready = in;
    }
    if (!s) { Kit::end(); return 0; }
    for (int i = 0; i < held.n;) { const int k = held.p[i]; if (!s->p[k].shown) held.cut(i); else if (ready(k)) { held.cut(i); marks.push(k); } else i++; }
    Row<i32> gone = {}; for (int i = 0; i < g.n; i++) {
      Set& q = g.p[i]; if (!q.used) continue;
      if (q.leave && ready(q.k)) gone.push(i);
      else if (q.old) { bool wait = false; for (int a = 0; a < q.nof && !wait; a++) wait = s->p[q.of[a]].shown && !ready(q.of[a]); if (!wait) gone.push(i); }
    }
    for (int i = 0; i < gone.n; i++) free(gone.p[i]); hfree(gone.p); Kit::end(); return marks.n;
  }
  void end() { for (int i = 0; i < g.n; i++) if (g.p[i].used) hfree(g.p[i].of); for (int i = 0; i < coats.n; i++) if (coats.p[i].used) hfree(coats.p[i].l); hfree(skins.p); hfree(coats.p); hfree(p.p); hfree(g.p); hfree(geos.p); hfree(geoWas.p); hfree(tabs.p); hfree(cores.p); hfree(held.p); hfree(marks.p); hfree(now); hfree(fine); Kit::free(); }
};
}

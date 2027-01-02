// New York's placed parts drawn (parts.h; as a layer: partsShown.h): whatever they are, however many, near or far, one draw, and one more
// for those that throw a shadow, and one for the lamps' glow at night. No part has a mesh: a mesh of 3 quads is drawn once for each cluster of each place,
// its corners read from the library's own texture (parts_low.mat).
//   squares  each is a tree of cells: 400 m, 200, 100, 50. A cell is drawn whole where it is far for its size, else its four are looked at; what is drawn of
//            it goes by one distance, that to its nearest point, in bands (parts.h BAND): only when that changes are its records written again
//   records  in pages of PAGE. A cell takes as many as it needs, each a block of the renderer's, with the cell's box: what is out of view isn't drawn
//   signs    their lettering is no part: one mesh of what is near (boards.h)
//   signals  the record has a head's turn in its junction's cycle (ways.h); the material knows the clock: nothing is sent when a light changes
#pragma once
#include "pen.h"
#include "parts.h"
#include "boards.h"
namespace game {
struct PartsDraw : Kit {
  // what a frame is drawn by (partsShown.h; the tests, in this order)
  struct Feed { double x, y, z, clock, lamps, see, shade, glow; float pts[4], pts2[4], col[4]; u32 map[2], on, text; double read; u32 grit[2]; }; // (see: how much farther than Low this tier sees; shade: how far what throws a shadow does, m, 0 none; glow: how far lamps are seen lit; text: the signs' picture, 0 not in yet; read: how far off a big sign is lettered; grit: what parts are made of, tex/partgrit.webp)
  enum { PAGE = 64, PAGES = MOST / PAGE, NODES = 85, SETS = 8, NONE = 255 };
  struct Block { u32 first, count; float box[6]; };
  struct Set { u32 mi, d, set; Block* b; i32 *next, free, used; bool cast, dirty; u32 grit; float told[4]; };
  struct Sq { u32 uid; i32 stir, wayed; u8 band[NODES]; i32 page[NODES]; }; // (band: what a cell is drawn at, NONE: not itself; page: the first of its pages, each telling the next, -1 none. Cells: the square, its 4, their 16, 64)
  const struct Stage* stage; const struct Soil* soil; /* (where what it is fed is read from: partsShown.h) */ Feed now; Sq** at; squares::Slot* of; i32 n, libVer; u32 lib, kinds, mesh_; Set S[SETS]; i32 nSet; bool pressed; double frameRecs;
  u32 glowMi, glowD, glowM; i32 glowVer, glowN; double gx, gz; Boards signs;

  // what a kind of surface is made of: its picture's number + 1 (tools/bake/part_pictures.py), 0 a plain colour (signs, lamps, glass)
  static int madeOf(const char* n) {
    static const struct { const char* name; int of; } MADE[] = {{"conc", 1}, {"plat", 1}, {"pier", 1}, {"side", 1}, {"stone", 1}, {"st_conc", 1}, {"air_conc", 1}, {"roof", 1}, {"st_pale", 1}, {"st_tan", 1}, {"screen", 1}, {"steel", 2}, {"pole", 2}, {"rail", 2}, {"wire_post", 2}, {"st_grey", 2}, {"st_green", 2}, {"st_blue", 2}, {"st_dark", 2}, {"sub_green", 2}, {"tie", 3}, {"wood", 3}, {"ballast", 4}, {"soil", 4}, {"st_brick", 5}};
    for (const auto& m : MADE) { int e = 0; while (m.name[e] && m.name[e] == n[e]) e++; if (m.name[e] == n[e]) return m.of; } return 0;
  }
  void start() {
    const placed::Lib& L = *placed::store().lib; libVer = placed::store().ver; const int Q = placed::QUADS * 4, w = 128 * Q, h = ((int)L.clusters + 127) / 128; float* t = (float*)halloc((u32)(w * h) * 16); memset(t, 0, (u32)(w * h) * 16);
    for (u32 k = 0; k < L.clusters * Q; k++) { const placed::Vtx& v = L.vtx()[k]; float* o = t + k * 4; o[0] = v.x * .001f; o[1] = v.y * .001f; o[2] = v.z * .001f; auto q = [](i8 c) { return (int)jround(c * 31 / 127.0) + 31; }; o[3] = (float)(q(v.n[0]) + 63 * (q(v.n[1]) + 63 * q(v.n[2])) + 262144 * v.kind); }
    lib = texture(w, h, RGBA32F); hfree(held); held = t; texels(lib, w, h, t, (u32)(w * h) * 16); /* (kept till the next: the renderer reads it where it lies) */
    float* c = anew<float>(L.kinds * 8); static const char* LIT[6] = {"red", "amber", "green", "glassdark", "state", "lamp"}; for (u32 k = 0; k < L.kinds; k++) { const placed::Kind& q = L.kind()[k]; float *a = c + k * 4, *b = a + L.kinds * 4; a[0] = q.rgb[0]; a[1] = q.rgb[1]; a[2] = q.rgb[2]; a[3] = q.rough; b[0] = q.lit; b[1] = q.metal; b[2] = 0; b[3] = (float)madeOf(q.name); for (int i = 0; i < 6; i++) { int e = 0; while (LIT[i][e] && LIT[i][e] == q.name[e]) e++; if (LIT[i][e] == q.name[e]) b[2] = (float)(i + 1); } }
    kinds = texture((int)L.kinds, 2, RGBA32F); texels(kinds, (int)L.kinds, 2, c, L.kinds * 32);
    float* p = anew<float>(Q * 3); u16* ix = anew<u16>(placed::QUADS * 6); for (int k = 0; k < Q; k++) { p[k * 3] = (float)k; p[k * 3 + 1] = p[k * 3 + 2] = 0; } for (int k = 0; k < placed::QUADS; k++) { static const u8 C[6] = {0, 1, 2, 0, 2, 3}; for (int e = 0; e < 6; e++) ix[k * 6 + e] = (u16)(k * 4 + C[e]); }
    static const Attr A[1] = {{POSITION, 0, F32 | 2, 0, 0, 12}}; const Buf B = {p, (u32)Q * 12}; mesh_ = mesh(Q, A, 1, &B, 1, ix, placed::QUADS * 6, {{0, 0, 0}, {1, 1, 1}});
  }
  float* held; float glowTold[12];
  int setFor(bool cast) { for (int k = 0; k < nSet; k++) if (S[k].cast == cast && S[k].free >= 0) return k; if (nSet == SETS) return -1; Set& s = S[nSet]; s = {}; s.cast = cast; s.told[0] = -1;
    s.b = (Block*)halloc(PAGES * sizeof(Block)); s.next = (i32*)halloc(PAGES * 4); for (int k = 0; k < PAGES; k++) { s.b[k] = {(u32)k * PAGE, 0, {0, 0, 0, 0, 0, 0}}; s.next[k] = k + 1 < PAGES ? k + 1 : -1; }
    s.mi = mi(mat::parts_low); tex(s.mi, par::parts_low::lib, lib, NEAREST); tex(s.mi, par::parts_low::kinds, kinds, NEAREST); s.grit = 0; How h; h.cull = false; h.cast = cast; s.d = draw(mesh_, s.mi, h); s.set = set(s.d, PAGES * PAGE, 2, par::parts_low::inst, PAGES * PAGE, {{0, 0, 0}, {1, 1, 1}}); blocks(s.set, s.b, PAGES); return nSet++; }
  void clearSets(bool live_) { for (int k = 0; k < nSet; k++) { Set& s = S[k]; if (live_) { drop(SET, s.set); drop(DRAW, s.d); drop(MI, s.mi); } hfree(s.b); hfree(s.next); s = {}; } nSet = 0; }
  void clear(bool live_) {
    for (int k = 0; k < n; k++) { hfree(at[k]); at[k] = 0; } clearSets(live_); if (live_) { drop(MESH, mesh_); drop(TEX, lib); drop(TEX, kinds); drop(DRAW, glowD); drop(MESH, glowM); drop(MI, glowMi); signs.clear(*this); } signs.none(); mesh_ = lib = kinds = glowD = glowM = glowMi = 0; glowVer = -1; glowN = 0; libVer = 0;
  }
  void release(Sq& q, int node) { for (int p = q.page[node]; p >= 0;) { Set& s = S[p / PAGES]; const int k = p % PAGES, nx = s.next[k]; s.b[k].count = 0; s.next[k] = s.free; s.free = k; s.used--; s.dirty = true; p = nx; } q.page[node] = -1; q.band[node] = NONE; }
  static int first(int level) { return level == 0 ? 0 : level == 1 ? 1 : level == 2 ? 5 : 21; }
  void releaseUnder(Sq& q, int level, int i) { for (int l = level + 1, m = 4; l < 4; l++, m *= 4) for (int k = 0; k < m; k++) if (const int o = first(l) + i * m + k; q.band[o] != NONE) release(q, o); }
  // one place's record. o: 8 numbers; c: which cluster
  static void record(const placed::Head& h, const placed::Place& p, bool with, float* o) {
    using namespace placed; const u32 hash = hashOf(h, p); const u32 sx = with ? 1000 : p.q[4], sy = with ? 1000 : p.q[5], sz = with ? 1000 : p.q[6], r = with ? 32768 : p.q[7]; u32 state = 0; float phase = 0;
    if (p.tag && partOf(p).flags & SIGNAL) { int g = 0; if (const ways::Joint* j = signalOf(h, p, g); j && j->kind == ways::J_SIGNALS && g < j->groups) { const double cyc = ways::TURN_S * j->groups; double v = (j->off - ways::TURN_S * g) / cyc; v -= fl(v); state = 1; phase = (float)(((int)(v * 2048) & 2047) + (j->groups > 2 ? 2048 : 0)); } }
    o[0] = (float)(h.a * squares::SIDE_M + p.q[0] * UNIT_M); o[1] = (float)(h.base + p.q[1] * UNIT_M); o[2] = (float)(h.c * squares::SIDE_M + p.q[2] * UNIT_M); o[3] = phase * 4096; o[4] = (float)(p.q[3] + 65536 * (hash >> 8 & 255)); o[5] = (float)(sx + 65536 * (r & 255)); o[6] = (float)(sy + 65536 * (r >> 8)); o[7] = (float)(sz + 65536 * state);
  }
  void write(const placed::Head& h, Sq& q, int node, int c0, int c1, int band, bool cast) {
    using namespace placed; release(q, node); q.band[node] = (u8)band; float ylo = 1e9f, yhi = -1e9f; for (int c = c0; c < c1; c++) if (h.at[c + 1] > h.at[c]) { ylo = (float)lo(ylo, h.lo[c]); yhi = (float)hi(yhi, h.hi[c]); } if (ylo > yhi) return;
    const int side = c1 - c0 == 64 ? 400 : c1 - c0 == 16 ? 200 : c1 - c0 == 4 ? 100 : 50; int cx = 0, cz = 0; for (int k = 0; k < 3; k++) { cx |= (c0 >> (k * 2) & 1) << k; cz |= (c0 >> (k * 2 + 1) & 1) << k; } const float X = (float)(h.a * squares::SIDE_M + cx * CELL_M), Z = (float)(h.c * squares::SIDE_M + cz * CELL_M); /* (a part reaches past its cell: most of them, 6 m; the longest, half their length) */ float past = 6;
    const placed::Lib& L = *store().lib; int set_ = -1, page = -1, k = PAGE; float* R = 0; i32 last = -1; auto shut = [&] { if (page < 0) return; S[set_].b[page].count = (u32)k; records(S[set_].set, page * PAGE, k, 2, R); frameRecs += k; };
    for (int i = h.at[c0]; i < h.at[c1]; i++) {
      const placed::Place& p = h.pl()[i]; if (band < p.from || band >= p.to || p.down) continue; const placed::Part& own = L.part()[p.part]; const bool with = own.with >= 0; if (own.flags & TREE && !with) continue; const placed::Part& d = with ? L.part()[own.with] : own; const int l = p.run == 2 ? 2 : band < p.near ? 0 : band < p.mid ? 1 : 2; if (!d.n[l]) continue; const float len = p.q[6] * .0005f * (float)(d.hi[2] - d.lo[2]) * .001f; if (len > past) past = len;
      float o[8]; record(h, p, with, o); for (int c = 0; c < d.n[l]; c++) {
        if (k == PAGE) { shut(); const int s = setFor(cast); if (s < 0) { page = -1; pressed = true; goto full; } Set& T = S[s]; const int f = T.free; T.free = T.next[f]; T.next[f] = -1; T.used++; T.dirty = true; if (last < 0) q.page[node] = s * PAGES + f; else S[last / PAGES].next[last % PAGES] = s * PAGES + f; last = s * PAGES + f; set_ = s; page = f; k = 0; R = anew<float>(PAGE * 8); }
        memcpy(R + k * 8, o, 32); R[k * 8 + 3] = o[3] + (float)(d.at[l] + c); k++; }
    }
    shut(); full:;
    for (int p = q.page[node]; p >= 0; p = S[p / PAGES].next[p % PAGES]) { float* b = S[p / PAGES].b[p % PAGES].box; b[0] = X - past; b[1] = ylo; b[2] = Z - past; b[3] = X + side + past; b[4] = yhi; b[5] = Z + side + past; }
  }
  void look(const placed::Head& h, Sq& q, int level, int i) {
    using namespace placed; const int m = 64 >> (level * 2), c0 = i * m, node = first(level) + i; const double side = 400 >> level; int cx = 0, cz = 0; for (int k = 0; k < 3; k++) { cx |= (c0 >> (k * 2) & 1) << k; cz |= (c0 >> (k * 2 + 1) & 1) << k; }
    if (h.at[c0 + m] == h.at[c0]) return; const double X = h.a * squares::SIDE_M + cx * CELL_M, Z = h.c * squares::SIDE_M + cz * CELL_M, dx = hi(0, hi(X - now.x, now.x - X - side)), dz = hi(0, hi(Z - now.z, now.z - Z - side)); double y1 = -INF; for (int c = c0; c < c0 + m; c++) y1 = hi(y1, h.hi[c]); const double dy = hi(0, now.y - y1), d = hyp3(dx, dy, dz) / now.see; const u8 was = q.band[node];
    if (level < 3 && d < 2 * side * (was != NONE ? .96 : 1.04) / now.see) { if (was != NONE) release(q, node); for (int k = 0; k < 4; k++) look(h, q, level + 1, i * 4 + k); return; }
    int b = was; if (b == NONE || d < BAND[b] * .97 || d > BAND[b + 1] * 1.03) { b = 0; while (b < NB - 1 && d >= BAND[b + 1]) b++; } if (b == was) return; if (was == NONE) releaseUnder(q, level, i); write(h, q, node, c0, c0 + m, b, now.shade > 0 && BAND[b] * now.see < now.shade);
  }
  // the lamps' light, a point each, at night
  void glow() {
    const bool on = now.on && now.lamps > .01 && now.map[0]; if (!on) { if (glowD) show(glowD, false); return; } if (!glowMi) { glowTold[0] = -1; glowMi = mi(mat::lamp_pts_low); tex(glowMi, par::lamp_pts_low::map, now.map[0], now.map[1]); }
    if (differ(now.pts, glowTold, 12)) { memcpy(glowTold, now.pts, 48); put4(glowMi, par::lamp_pts_low::pts, now.pts); put4(glowMi, par::lamp_pts_low::pts2, now.pts2); put3(glowMi, par::lamp_pts_low::color, now.col); } if (glowVer == MAP.parted && hyp2(now.x - gx, now.z - gz) < 120) { if (glowD) show(glowD, true); return; }
    glowVer = MAP.parted; gx = now.x; gz = now.z; drop(DRAW, glowD); drop(MESH, glowM); glowD = glowM = 0; Vec<float> P; float b[6] = {1e9f, 1e9f, 1e9f, -1e9f, -1e9f, -1e9f}; const double r = now.glow + 120;
    for (int k = 0; k < n; k++) if (const placed::Head* h = (const placed::Head*)of[k].p) { const double x = h->a * squares::SIDE_M, z = h->c * squares::SIDE_M; if (hyp2(hi(0, hi(x - gx, gx - x - 400)), hi(0, hi(z - gz, gz - z - 400))) > r) continue;
      for (int i = 0; i < h->n && P.n < 3 * 16000; i++) { const placed::Place& p = h->pl()[i]; if (placed::gone(p) || p.down) continue; const placed::Part& q = placed::partOf(p); if (!(q.flags & placed::LAMP)) continue; const double l[3] = {q.lamp[0], q.lamp[1], q.lamp[2]}; double w[3]; placed::poseOf(*h, p).out(l, w); if (hyp2(w[0] - gx, w[2] - gz) > r) continue; float* o = P.add(3); for (int e = 0; e < 3; e++) { o[e] = (float)w[e]; b[e] = (float)lo(b[e], o[e]); b[3 + e] = (float)hi(b[3 + e], o[e]); } } }
    glowN = P.n / 3; if (!glowN) return; float* c = anew<float>(P.n); for (int k = 0; k < P.n; k++) c[k] = 1; u16* ix = anew<u16>(glowN); for (int k = 0; k < glowN; k++) ix[k] = (u16)k; static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{P.p, (u32)P.n * 4}, {c, (u32)P.n * 4}}; glowM = mesh(glowN, A, 2, B, 2, ix, glowN, boxOf(b), 2, 0); How h; h.order = build::THROUGH; h.bits = 1 | 8; /* (in the water and the wet streets too) */ glowD = draw(glowM, glowMi, h); rank(glowD, build::THROUGH, 1); show(glowD, true);
  }
  void frame() {
    const bool lost = !live(); begin(); frameRecs = 0; const squares::Map& Q = MAP; const int m = Q.na * Q.nc; if (lost) clear(false); if (of != Q.s || n != m || (placed::has() ? placed::store().ver : 0) != libVer) { clear(!lost); hfree(at); at = (Sq**)halloc(m * sizeof(Sq*) + 16); memset(at, 0, m * sizeof(Sq*)); of = Q.s; n = m; }
    if (placed::has() && m) {
      if (!lib) start(); pressed = false; for (int k = 0; k < m; k++) {
        const placed::Head* h = (const placed::Head*)of[k].p; Sq*& q = at[k]; if (q && (!h || q->uid != h->uid || q->stir != h->stir || (h->lit && q->wayed != Q.wayed))) { for (int i = 0; i < NODES; i++) if (q->band[i] != NONE) release(*q, i); hfree(q); q = 0; } if (!h || !h->n) continue;
        if (!q) { q = (Sq*)halloc(sizeof(Sq)); q->uid = h->uid; q->stir = h->stir; q->wayed = Q.wayed; memset(q->band, NONE, NODES); for (i32& p : q->page) p = -1; } look(*h, *q, 0, 0); }
      const float v[4] = {(float)(now.clock - 138 * fl(now.clock / 138)), (float)now.lamps, now.grit[0] ? 1.f : 0.f, 0};
      for (int k = 0; k < nSet; k++) { Set& s = S[k]; if (s.dirty) { s.dirty = false; blocks(s.set, s.b, PAGES); float b[6] = {1e9f, 1e9f, 1e9f, -1e9f, -1e9f, -1e9f}; for (int i = 0; i < PAGES; i++) if (s.b[i].count) for (int e = 0; e < 3; e++) { b[e] = (float)lo(b[e], s.b[i].box[e]); b[3 + e] = (float)hi(b[3 + e], s.b[i].box[3 + e]); } if (s.used) bounds(s.set, boxOf(b)); } if (now.grit[0] && s.grit != now.grit[0]) { s.grit = now.grit[0]; tex(s.mi, par::parts_low::grit, now.grit[0], now.grit[1]); } if (differ(v, s.told, 4)) { memcpy(s.told, v, 16); put4(s.mi, par::parts_low::now, v); } show(s.d, now.on && s.used); }
      glow(); signs.frame(*this, of, n, kinds, {now.x, now.y, now.z, now.read, now.see, (float)now.lamps, now.text, now.on != 0});
    }
    end();
  }
};
EX(pdNew) PartsDraw* pdNew() { PartsDraw* D = (PartsDraw*)halloc(sizeof(PartsDraw)); memset((void*)D, 0, sizeof(PartsDraw)); D->glowVer = -1; return D; }
// what the signs are lettered from: src/signText.js letters()
EX(pdLetters) void pdLetters(PartsDraw* D, const float* p) { memcpy(&D->signs.L, p, sizeof(Boards::Letters)); }
EX(pdFeed) PartsDraw::Feed* pdFeed(PartsDraw* D) { return &D->now; }
EX(pdFrame) void pdFrame(PartsDraw* D) { D->frame(); }
// (tests: what a kind of surface is made of, by its name)
EX(pdMadeOf) int pdMadeOf(const char* name) { return PartsDraw::madeOf(name); }
EX(pdFree) void pdFree(PartsDraw* D) { D->clear(false); hfree(D->at); hfree(D->held); D->free(); hfree(D); }
// what there is, for tools: 0 clusters, 1 draws, 2 pages in use, 3 records written in the last frame, 4 1: not all of it fitted, 5 lamps lit, 8 signs lettered, 9 pieces of their lettering, 10 times that was made; 6 and 7: clusters in view of a camera (its matrix from the world to the screen, 16 numbers at m), and of them those that throw a shadow
EX(pdCount) double pdCount(PartsDraw* D, int what, const double* m) {
  if (what == 3) return D->frameRecs; if (what == 4) return D->pressed; if (what == 5) return D->glowN; if (what > 7) return what == 8 ? D->signs.shown : what == 9 ? D->signs.quads : D->signs.made; double v = 0; for (int k = 0; k < D->nSet; k++) { const PartsDraw::Set& s = D->S[k]; if (what == 1) { v += s.used > 0; continue; } if (what == 2) { v += s.used; continue; } if (what == 7 && !s.cast) continue;
    for (int i = 0; i < PartsDraw::PAGES; i++) { const auto& b = s.b[i]; bool in = b.count > 0; if (what > 5) for (int p = 0; p < 5 && in; p++) { bool some = false; for (int c = 0; c < 8 && !some; c++) { const double x = b.box[c & 1 ? 3 : 0], y = b.box[c & 2 ? 4 : 1], z = b.box[c & 4 ? 5 : 2]; auto row = [&](int r) { return m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; }; const double w = row(3); some = p == 4 ? w > 0 : (p & 1 ? w - row(p >> 1) : w + row(p >> 1)) > 0; } in = some; } if (in) v += b.count; } } return v;
}
}

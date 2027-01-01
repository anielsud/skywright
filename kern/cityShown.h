// What a place's own layers (setup.h) are made of, out of its stored files and its World: the new streets' signs, a city's buildings and signs, its landmark bridges, the Statue of Liberty, the cable cars' cables,
// the railways. For the website's layers (src/gfx/layers) and the app's (tools/native/app/game.cpp) alike:
//   cvOf      a layer's list (setup.h layerNew's a, 16 numbers), or 0: this World has none of it (or none yet). It points into the arena: made just before the layer is
//   bridges   bridges.bin.gz (Low: bridges-low.bin.gz; tools/bake/bridges.mjs): 'SKBR', the header's length, the header (JSON), the arrays at 4 bytes each:
//               meshes { name, c: its middle (x, z), n: quads up to the end of each level, at: { a stream's name: where }, box: in steps of 1 / pq m, p0, p1, halfW: the line its distance is from }
//               cables { n: corners, i: indices (each Medium's and High's, then Ultra's), pos, nor, col (colour, radius), ix }; lines (Low) { n, at }: the suspenders; lights (not Low) { n, pos, col }
//   railways  every line of the map but those in tunnels, laid on the ground by square of 2 km, each a job of the one queue (railJob.h), one at a time, once the flight has begun (rwFrame, a frame). With no
//             worker they are made here, one a frame. Drawn by tracks.h
//   window    where the new streets' squares are drawn the old ground, the water and the railways are cut away (scene.h, waters.h, tracks.h), by this window (window.h)
#pragma once
#include "placeWhole.h"
namespace game { namespace cityshown {
static double at(const void* p) { return (double)(uptr)p; }
struct List { double* a; int n; List() : a(azero<double>(16)), n(1) {} List& add(double v) { a[n++] = v; return *this; } }; // (a[0] is the ground's: the host's to say)

// ---- the letters of the road signs' picture (assets/pictures/signs-text.webp, 1024 x 512, painted by tools/bake/pictures/signs-text.js by src/signText.js, the same numbers): boards.h Letters
static const float* letters() {
  constexpr double W = 1024, H = 512, K = 60.0 / 46, LW = 51, LH = 64; Boards::Letters* L = anew<Boards::Letters>(1); typedef Boards::Rect R;
  static constexpr double CELL[Boards::CELLS][4] = {{576, 392, 48, 48}, {656, 408, 16, 16}, {456, 392, 104, 104}, {4, 264, 184, 184}, {196, 264, 253, 88}, {196, 360, 253, 88}, {912, 268, 72, 112}, {456, 268, 104, 104}, {568, 268, 104, 104}, {680, 268, 104, 104}, {792, 268, 104, 104}};
  for (int k = 0; k < Boards::CELLS; k++) { const double* c = CELL[k]; L->cell[k] = R{(float)(c[0] / W), (float)(c[1] / H), (float)((c[0] + c[2]) / W), (float)((c[1] + c[3]) / H)}; }
  for (int i = 0; i < Boards::GLYPHS; i++) { const double x = i % 20 * LW, y = i / 20 * LH, a = SignFaces::ADV[i] * K; L->glyph[i] = R{(float)((x + 0.5) / W), (float)(y / H), (float)((x + 0.5 + a) / W), (float)((y + LH) / H)}; L->adv[i] = (float)a; }
  L->h = (float)LH; L->base = 47; L->cap = 43.2f; return (const float*)L;
}
static bool lettered(const Making& M) { const nature::SquaresIndex& X = M.data->more->squares; if (!X.on || !X.text) return false; double n = 0; ::Json J(X.text, X.len); J.obj([&](::Json::Str k) { if (k.is("signs") && J.at() != 'n') n = J.num(); else J.skip(); }); return n > 0; }

// ---- the bridges
struct BridgeFile {
  struct Mesh { double c[2], n[5], at[5], box[6], p0[3], p1[3], half; int levels; }; struct Cable { double n[2], i[2], pos, nor, col, ix; }; // (at: STREAMS, in its order)
  nature::Stored::Bridges& B; Vec<Mesh> mesh; Vec<Cable> cable; double pq = 1, line[2] = {0, 0}, light[3] = {0, 0, 0}; bool bad = false;
  static int nums(::Json& J, double* o, int most) { return glb::nums(J, o, most); }
  BridgeFile(nature::Stored::Bridges& b) : B(b) {
    static const char* const STREAMS[5] = {"pos", "tan", "uv", "col", "atl"}; ::Json J(B.f.out + 8, B.len); J.obj([&](::Json::Str k) {
      if (k.is("pq")) pq = J.num();
      else if (k.is("meshes")) J.arr([&] { Mesh m; memset(&m, 0, sizeof m); J.obj([&](::Json::Str q) { if (q.is("c")) nums(J, m.c, 2); else if (q.is("n")) m.levels = (int)lo(5, nums(J, m.n, 5)); else if (q.is("box")) nums(J, m.box, 6); else if (q.is("p0")) nums(J, m.p0, 3); else if (q.is("p1")) nums(J, m.p1, 3); else if (q.is("halfW")) m.half = J.num();
        else if (q.is("at")) J.obj([&](::Json::Str a) { int e = 0; while (e < 5 && !a.is(STREAMS[e])) e++; const double v = J.num(); if (e < 5) m.at[e] = v; }); else J.skip(); }); mesh.push(m); });
      else if (k.is("cables")) J.arr([&] { Cable c; memset(&c, 0, sizeof c); J.obj([&](::Json::Str q) { if (q.is("n")) nums(J, c.n, 2); else if (q.is("i")) nums(J, c.i, 2); else if (q.is("pos")) c.pos = J.num(); else if (q.is("nor")) c.nor = J.num(); else if (q.is("col")) c.col = J.num(); else if (q.is("ix")) c.ix = J.num(); else J.skip(); }); cable.push(c); });
      else if (k.is("lines") && J.at() != 'n') J.obj([&](::Json::Str q) { if (q.is("n")) line[0] = J.num(); else if (q.is("at")) line[1] = J.num(); else J.skip(); });
      else if (k.is("lights") && J.at() != 'n') J.obj([&](::Json::Str q) { if (q.is("n")) light[0] = J.num(); else if (q.is("pos")) light[1] = J.num(); else if (q.is("col")) light[2] = J.num(); else J.skip(); }); else J.skip(); }); bad = !J.done();
  }
  // where bytes a up to a + n of its arrays lie, opened now if they weren't (0: broken there)
  const u8* bytes(double a, double n) { nature::InLand s; const double end = (double)(B.f.size - B.base); if (!(a >= 0 && n >= 0 && a + n <= end) || !B.f.need(B.base + (u32)a, B.base + (u32)(a + n))) { bad = true; return 0; } return B.f.out + B.base + (u32)a; }
};
static const double* broken(const char* what) { theMaking().stop("assets/real/", theMaking().data->id, what, " is damaged"); return 0; }
static const double* bridges(Making& M) {
  auto& B = M.data->more->bridges; if (!B.f.out) return 0; BridgeFile F(B); const int most = M.tier == 3 ? 5 : M.tier == 2 ? 3 : 1, u = M.tier == 3, n = F.mesh.n, nc = F.cable.n; // (how many of its levels a tier has)
  static constexpr double NEAR2[4] = {4000, 1, 1500, 2}, NEAR3[6] = {6000, 1, 2500, 3, 1000, 4}; /* (m from its nearest point, and the level from there on) */ const int nr = M.tier == 3 ? 3 : M.tier == 2 ? 2 : 0; double* reach = anew<double>(nr * 2 + 1); memcpy(reach, M.tier == 3 ? NEAR3 : NEAR2, (u32)nr * 16);
  Arch* A = azero<Arch>(n + 1); for (int k = 0; k < n; k++) {
    const BridgeFile::Mesh& m = F.mesh[k]; const int L = lo(most, m.levels); if (L < 1) { F.bad = true; break; } const double s = 1 / F.pq, nv = m.n[L - 1] * 4; static constexpr int EACH[5] = {8, 8, 4, 4, 4}; uptr* p = (uptr*)anew<double>(5); for (int e = 0; e < 5; e++) p[e] = (uptr)F.bytes(m.at[e], nv * EACH[e]);
    float *own = anew<float>(6), *stand = azero<float>(16), *round = anew<float>(6); for (int e = 0; e < 6; e++) { own[e] = (float)m.box[e]; round[e] = (float)(m.box[e] * s + (e % 3 == 0 ? m.c[0] : e % 3 == 2 ? m.c[1] : 0) + (e < 3 ? -1 : 1)); } stand[0] = stand[5] = stand[10] = (float)s; stand[12] = (float)m.c[0]; stand[14] = (float)m.c[1]; stand[15] = 1;
    Span* sp = azero<Span>(1); sp->levels = L; for (int e = 0; e < 5; e++) sp->n[e] = (i32)(m.n[e] * 6); if (L > 1) { memcpy(sp->a, m.p0, 24); memcpy(sp->b, m.p1, 24); sp->half = m.half; } A[k] = {nv, at(p), at(own), at(stand), at(round), at(sp)};
  }
  Given* C = azero<Given>(nc + 1); for (int k = 0; k < nc; k++) { const BridgeFile::Cable& c = F.cable[k]; const int wide = c.n[1] > 65535 ? 4 : 2; C[k].corners = c.n[u]; C[k].indices = c.i[u]; C[k].wide = wide == 4; C[k].ix = at(F.bytes(c.ix, c.i[u] * wide)); C[k].pos = at(F.bytes(c.pos, c.n[u] * 12)); C[k].nor = at(F.bytes(c.nor, c.n[u] * 12)); C[k].col = at(F.bytes(c.col, c.n[u] * 16)); }
  Given* l = 0; if (F.line[0] > 0) { l = azero<Given>(1); l->corners = F.line[0]; l->pos = at(F.bytes(F.line[1], F.line[0] * 12)); } if (F.bad) return broken(M.tier ? "/bridges.bin.gz" : "/bridges-low.bin.gz");
  return List().add(n).add(at(A)).add(nr).add(at(reach)).add(nc).add(at(C)).add(at(l)).a;
}
// Ultra's necklaces and tower lights
static const double* lights(Making& M) {
  auto& B = M.data->more->bridges; if (!B.f.out || M.tier < 3) return 0; BridgeFile F(B); if (!(F.light[0] > 0)) return 0; const double n = F.light[0]; const u8 *p = F.bytes(F.light[1], n * 12), *c = F.bytes(F.light[2], n * 12); return F.bad ? broken("/bridges.bin.gz") : List().add(n).add(at(p)).add(at(c)).a;
}

// ---- the statue (her forms, each from its distance to the next one's: m; her flame), the cables
static const double* landmarks(Making& M) {
  const auto& S = M.data->more->statue; const bool her = M.data->spot.statue && S.g.file; const float* wire = M.drapes ? M.drapes->cable : 0; const int nWire = wire ? M.drapes->nCable : 0; const int nMark = models::here() ? M.data->spot.marks : 0; if (!her && !nWire && !nMark) return 0; List L; static constexpr double FORMS[3] = {0, 450, 1600};
  if (her) {
    Given* G = azero<Given>(4); float* T = azero<float>(64); glb::Open O(S.g); const StatueAt A = statueAt(M.data); const double c = -A.fz, s = -A.fx; /* (she faces -Z in the model) */
    for (int k = 0; k < 4; k++) {
      const glb::Node& d = S.form[k]; const i32* a = S.g.mesh.p[d.mesh].a; float *P = O.floats(a[glb::PLACES], 3), *N = O.floats(a[glb::NORMALS], 3), *C = O.floats(a[glb::COLOURS], 3); int ni = 0; const u32* I = O.corners(a[glb::CORNERS], ni); if (O.bad) return broken(": the statue's scan"); const int n = S.g.list.p[a[glb::PLACES]].n;
      if (n > 65535) return broken(": the statue's scan"); u16* J = anew<u16>(ni + 1); for (int i = 0; i < ni; i++) { if (I[i] >= (u32)n) return broken(": the statue's scan"); J[i] = (u16)I[i]; } float* b = anew<float>(6); { double w[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { w[i % 3] = lo(w[i % 3], P[i]); w[i % 3 + 3] = hi(w[i % 3 + 3], P[i]); } for (int e = 0; e < 3; e++) { b[e] = (float)((w[e] + w[e + 3]) / 2); b[e + 3] = (float)((w[e + 3] - w[e]) / 2); } }
      G[k].corners = n; G[k].indices = ni; G[k].pos = at(P); G[k].nor = at(N); G[k].col = at(C); G[k].ix = at(J); G[k].box = at(b);
      const double m[16] = {c * d.s[0], 0, -s * d.s[0], 0, 0, d.s[1], 0, 0, s * d.s[2], 0, c * d.s[2], 0, c * d.t[0] + s * d.t[2] + A.x, d.t[1] + A.y0, -s * d.t[0] + c * d.t[2] + A.z, 1}; for (int e = 0; e < 16; e++) T[k * 16 + e] = (float)m[e];
    }
    double* D = anew<double>(3); memcpy(D, FORMS, 24); L.add(3).add(at(G)).add(at(T)).add(at(D)).add(1);
  } else L.add(0).add(0).add(0).add(0).add(0);
  double* K = anew<double>(nMark * 4 + 1); for (int k = 0; k < nMark; k++) { markOf(M.data, k, K + k * 4); K[k * 4 + 3] = at(M.data->spot.mark[k].name); }
  return L.add(nWire).add(at(wire)).add(nMark).add(at(K)).add(raceway::of(M.data) ? at(&M.data->more->track) : 0).a; // (the landmarks that are models of their own: where each is, its name)
}
} // (cityshown)

// ---- the railways
struct Railways {
  static constexpr double CELL = 2000, STEEL_D[4] = {600, 900, 1500, 1500}, BED_D[4] = {4000, 6000, 10000, 12000}; static constexpr int WHAT = 9; // (how far off the rails, 14 cm wide, are drawn, under a pixel past that; their bed; WHAT: this kind of work's number in the queue)
  struct Cell { i32 i, j; Row<i32> of; }; Tracks* T; Row<Cell> cells; int next, job, id; queue::JobQueue* q; i32 gen; u8* b; u32 nb; Row<double> a, h; bool off, taken; i32 lost; // (next: the square after the one a worker has; off: a worker failed: the rest are made here; taken: the page has T, and lets it go; lost: jobs that couldn't be done)
  // the lines by the squares they may be in, each in the order it is first come to
  void sort(const nature::PlaceData& P) {
    const double* p = P.track.p; for (int k = 0, from = 0; k < P.trackEnd.n; k++) { const int end = P.trackEnd.p[k] >> 1; for (int v = from; v + 1 < end; v++) { const double *A = p + v * 2, *B = A + 2; for (int i = (int)fl((lo(A[0], B[0]) - 1) / CELL); i <= (int)fl((hi(A[0], B[0]) + 1) / CELL); i++) for (int j = (int)fl((lo(A[1], B[1]) - 1) / CELL); j <= (int)fl((hi(A[1], B[1]) + 1) / CELL); j++) put(i, j, k); } from = end; }
  }
  void put(int i, int j, int k) { int c = 0; while (c < cells.n && (cells.p[c].i != i || cells.p[c].j != j)) c++; if (c == cells.n) cells.push({i, j, {}}); Row<i32>& L = cells.p[c].of; if (!L.n || L.p[L.n - 1] != k) L.push(k); }
  // a square's job (railJob.h): { its number, its side }, { points, on a bridge } a line, their places
  void pack(const nature::PlaceData& P, const Cell& c) {
    int n = 0; const auto from = [&](int k) { return k ? P.trackEnd.p[k - 1] >> 1 : 0; }; for (int e = 0; e < c.of.n; e++) n += (P.trackEnd.p[c.of.p[e]] >> 1) - from(c.of.p[e]); const u32 I = 128 + 32, X = (I + (u32)c.of.n * 8 + 15) & ~15u; nb = X + (u32)n * 16; hfree(b); b = (u8*)halloc(nb); memset(b, 0, nb);
    i32* H = (i32*)b; H[0] = 128; H[1] = 3; H[2] = (i32)I; H[3] = c.of.n * 2; H[4] = (i32)X; H[5] = n * 2; const double C[3] = {(double)c.i, (double)c.j, CELL}; memcpy(b + 128, C, 24); i32* o = (i32*)(b + I); double* x = (double*)(b + X); for (int e = 0; e < c.of.n; e++) { const int k = c.of.p[e], f = from(k), m = (P.trackEnd.p[k] >> 1) - f; *o++ = m; *o++ = P.trackEnd.p[k] & 1; memcpy(x, P.track.p + f * 2, (u32)m * 16); x += m * 2; }
  }
  int send(int n, int worker) { const crew::Sent y[2] = {{(uptr)a.p, (uptr)a.n * 8, 0, 0}, {(uptr)h.p, (uptr)h.n * 8, 0, 0}}; return crew::post({worker, n, ::JOB_RAIL, id, (uptr)b, nb, (uptr)y, 2}); }
  void heights(int n) { const int m = crew::size(n, 0) / 8, f = a.n; for (int k = 0; k < m; k++) a.push(0); crew::read(n, 0, 0, (u32)m * 8, a.p + f); for (int k = 0; k < m / 3; k++) h.push(gridAt(a.p[f + k * 3], a.p[f + k * 3 + 1])); crew::drop(n); }
  // job n's answer: a square's bed, the bed's coarse copy, its rails
  void answer(int n, int end) {
    if (end != ::JOB_DONE) { char w[200]; crew::whyOf(n, w, 200); crew::drop(n); lost++; theMaking().stop("[rails] ", w); return; }
    const u32 m = (u32)crew::size(n, 0); u8* B = (u8*)halloc(m + 16); crew::read(n, 0, 0, m, B); crew::drop(n); static constexpr int KIND[3] = {Tracks::BED, Tracks::COARSE, Tracks::STEEL}; for (int k = 0; k < 3; k++) { const int s = 8 + k * 8; if (const float* P = inBlock<float>(B, s)) { const int nv = countIn(B, s) / 3, ni = countIn(B, s + 5); T->take(KIND[k], nv, ni, ni / 3 > 65535 ? 4 : 2, P, inBlock<float>(B, s + 1), inBlock<u8>(B, s + 5), inBlock<double>(B, s + 6)); } } hfree(B);
  }
  void over() { job = 0; a.n = h.n = 0; hfree(b); b = 0; }
  static void told(void* self, int n, int end) {
    Railways& R = *(Railways*)self; if (!n) { if (R.job && R.q->find(R.job) < 0) { R.over(); R.next--; R.off = true; } return; } if (n != R.job) { crew::drop(n); return; } if (end == ::JOB_ASKS) { R.heights(n); R.send(n, R.q->worker(n)); return; }
    { AtHome s; R.q->done(n); } R.answer(n, end); R.over();
  }
  // the next square, if there is nothing on its way: a worker's, or here (here: whoever steps the World wants it all done in its own time). true: some of it is still to come
  bool frame(const nature::PlaceData& P, queue::JobQueue* Q, bool here) {
    if (job) return true; if (next == cells.n) return false; if (Q && !off && !here) { q = Q; if (!gen) { { AtHome s; gen = Q->begin(); } crew::join(gen, this, told, placeNow()); } { AtHome s; job = Q->ask(gen, {WHAT, 1, 1, 0, -1, 5}, p_clock()); } if (!job) return true; pack(P, cells.p[next++]); send(job, Q->worker(job)); return true; }
    pack(P, cells.p[next++]); const int n = crew::here(); int e = send(n, -1); while (e == ::JOB_ASKS) { heights(n); e = send(n, -1); } answer(n, e); over(); return next < cells.n;
  }
  void end() { if (gen) { crew::leave(gen); AtHome s; q->end(gen); } crew::idle(id); over(); for (int k = 0; k < cells.n; k++) hfree(cells.p[k].of.p); hfree(cells.p); hfree(a.p); hfree(h.p); if (!taken) { T->end_(); hfree(T); } }
};
static Railways* railways(Making& M) {
  if (M.rails_ || !M.data->trackEnd.n) return M.rails_; static i32 count = 0; const int t = M.tier; Railways* R = (Railways*)halloc(sizeof(Railways)); memset((void*)R, 0, sizeof *R); R->id = 1 << 20 | (count = count + 1 & 0xffff); /* (past the cities' numbers) */ float look[10]; static constexpr u32 RGB[2] = {0x4e463e, 0x8b9097}; static constexpr float METAL[2] = {0, 0.8f}, ROUGH[2] = {1, 0.4f};
  for (int k = 0; k < 2; k++) { stood::rgb(look + k * 5, RGB[k]); look[k * 5 + 3] = METAL[k]; look[k * 5 + 4] = ROUGH[k]; } { AtHome s; R->T = tracksNew(Railways::STEEL_D[t], Railways::BED_D[t], look); } R->sort(*M.data); return M.rails_ = R;
}
void Making::railwaysEnd() { if (rails_) { rails_->end(); hfree(rails_); rails_ = 0; } hfree(window); window = 0; }

// ---- the window of a World that has squares: see the top
void Making::windowed() { if (window || !(streets_ || squared)) return; window = (Window*)halloc(sizeof(Window)); memset((void*)window, 0, sizeof *window); }
} // (game)
using game::Making;
// layer `layer` (outputs.h lays) of the World this is
EX(cvOf) const double* cvOf(int layer) {
  using namespace game; namespace cs = cityshown; Making& M = theMaking(); areset(); const auto one = [](const void* p) { return p ? cs::List().add(cs::at(p)).a : (const double*)0; }; switch (layer) {
    case lays::world_squares: return M.data->more->squares.on && M.data->more->squares.n ? cs::List().a : 0;
    case lays::world_parts: { const auto& X = M.data->more->squares; bool any = false; for (int k = 0; X.on && k < X.na * X.nc && !any; k++) any = X.is[k] & 4; return any ? cs::List().add(cs::lettered(M) ? cs::at(cs::letters()) : 0).a : 0; }
    case lays::world_towns_city: return one(M.sky_ ? M.sky_->c : 0); case lays::world_towns_signs: return one(M.sky_ ? M.sky_->sg : 0); case lays::world_towns_rails: { Railways* R = railways(M); return one(R ? R->T : 0); }
    case lays::world_towns_bridges: return cs::bridges(M); case lays::world_towns_bridgeLights: return cs::lights(M); case lays::world_towns_landmarks: return cs::landmarks(M); default: return 0; }
}
// what has been knocked down (scene.h Soil wreck), 0: nothing can be here
EX(cvWreck) const game::Wreck* cvWreck() { return game::theMaking().wreck; }
// whether its new streets have signs with words on (fact::signs)
EX(cvSigns) int cvSigns() { return game::cityshown::lettered(game::theMaking()); }
// how far off, squared, a city's awnings are painted on its walls (scene.h Soil awnings): past those that stand out from them (cityTables.h)
EX(cvAwnings) double cvAwnings() { const Making& M = game::theMaking(); if (!M.sky_) return 0; const double s = game::citystream::csTier(M.tier, 1); return s ? (s + 60) * (s + 60) : 0; }
// what is cut out of the old ground about the camera (x, z), of a World whose squares the page runs (World.onSquares)
EX(cvWindow) void cvWindow(double x, double z) { Making& M = game::theMaking(); M.windowed(); if (M.window) M.window->look(x, z); }
// that window, for the water (waters.h Sea frame); 0: none yet
EX(cvCut) const game::Window* cvCut() { return game::theMaking().window; }
// (tests: what the terrain is cut by in a box, as one number: window.h print)
EX(cvPrint) u32 cvPrint(double x0, double z0, double x1, double z1) { static const game::Window w = {}; return w.print(x0, z0, x1, z1); }
// whether its real ledges are in its squares (show.h D_SQUARES)
EX(cvLedged) int cvLedged() { const Making& M = game::theMaking(); return M.streets_ && M.streets_->ledged; }
// how it stands (tools, tests): the city's meshes that are in the renderer, the bytes of them, how much is on its way still of what is near this camera (tall groups, low tiles, relief ..., and squares: not sqReady, which stays true once the first view has been in), the railways' squares laid; then what the third is of: low tiles, meshes to be handed over, jobs, tall groups, squares
EX(cvSay) const double* cvSay() {
  using namespace game; static double o[9]; Making& M = theMaking(); memset(o, 0, sizeof o);
  if (M.sky_) { const City& c = *M.sky_->c; const citystream::Stream& S = *M.sky_->S; o[0] = c.stat[City::ST_MESHES]; for (const auto& l : c.mem) o[1] += l[3] + l[4]; o[4] = S.queue.n; o[5] = S.feedQ.n - S.fed; for (int k = 0; k < S.jobs.n; k++) o[6] += S.jobs.p[k].kind != ::JOB_FAR; o[6] += S.arr.on; for (int k = 0; k < S.tallQ.n; k++) o[7] += S.rankOf(S.tallQ.p[k]) < citystream::TALL_VIEW; }
  if (M.streets_) { crew::There h(&NOWHERE); o[8] = M.streets_->out.n + M.streets_->done.n + (squares::ready(squares::FIRST_VIEW) < 1); } if (M.rails_) o[3] = M.rails_->T->Q.n; for (int k = 4; k < 9; k++) o[2] += o[k]; return o;
}
// a frame of the railways being laid. q: the workers' queue, 0 none; here: not by them. 1: there is more to come
EX(rwFrame) int rwFrame(game::queue::JobQueue* q, int here) { Making& M = game::theMaking(); game::Railways* R = game::railways(M); return R && R->frame(*M.data, q ? q : game::crew::theirs(), here != 0); }
// what draws them, whoever asks lets it go (src/lastingK.js); how many squares' meshes there are
EX(rwTake) game::Tracks* rwTake() { game::Railways* R = game::railways(game::theMaking()); if (!R) return 0; R->taken = true; return R->T; }
EX(rwCount) int rwCount(const game::Tracks* T) { return T->Q.n; }
EX(rwCorners) double rwCorners(const game::Tracks* T) { double n = 0; for (int k = 0; k < T->Q.n; k++) n += T->Q.p[k].ni; return n; } // (of all of them: tests)
// what this World has in the renderer and keeps itself goes from there: its city's meshes, its railways' (the layers that draw them gone before). The records: penTape of it, one at a time: which 0, 1 ..; 0: no more
EX(cvLeave) game::Kit* cvLeave(int which) { Making& M = game::theMaking(); if (which == 0 && M.sky_ && !M.sky_->taken) { M.sky_->c->leave(1); return M.sky_->c; } if (which < 2 && M.rails_ && !M.rails_->taken) { M.rails_->T->leave(true); return M.rails_->T; } return 0; }

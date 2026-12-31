// The houses of a place with no city, made with its World (place.h buildTowns): what stands where is read of the map (placeData.h Houses), set back from the network's streets, left out where the game's own airport
// or marina is; those round where the flight starts are built then, the rest a chunk at a time as the camera comes near them or something runs into one (villageNeed: hits.h). How a house is made: village.h; how
// they are drawn: homes.h; what is solid of them: solids.h. All of it is the World's own, and goes with it
#pragma once
#include "placeTrees.h"
namespace game {
// what the tools set before a World is made: KEEP each chunk's vertices kept as they were written too (Towns::raw), WHOLE no wall cut into plain pieces (cityMesh.h)
enum { TOWN_KEEP = 1, TOWN_WHOLE = 2 }; static i32 TOWN_HOW = 0;
// The houses that were surveyed (chalets.h) stand with their chunk as light ones, and those near the camera dressed: windows, shutters, balconies, gutters, gardens. A CELL of them at a time is written again so
// when the camera comes within DRESSED m, a mesh of its own (Homes::guest); in the frame that is sent the light ones are hidden (marked as gone), and shown again when it is let go, KEEP_ON m farther. What a
// house has suffered, and how it was moved onto its square, both have
struct Towns {
  Village V;
  static constexpr double CELL = 250, DRESSED[4] = {0, 700, 1000, 1000}, KEEP_ON = 200; enum { GONE = 255, A_GO = 4 }; // (by tier; A_GO: houses a go)
  struct Cell { i32 first, n, h; u8 made, in; double x, z; }; struct Worn { i32 cell; u32 first, n; u8 val; float y; }; Row<Cell> cells; Row<i32> celled; Row<Worn> worn; i32 making, madeN; // (first, n: its houses in celled; h: its chunk in H; made: written; in: sent. Worn, a building each: which cell, its vertices there, its damage, its height as it was written; making: the cell being written, -1)
  static constexpr double CHUNK[4] = {1000, 2000, 2000, 2000}, LEAST[4] = {60, 25, 0, 0}, VIEW[4] = {4500, 8000, 14000, 15000}, VERGE = 1.5, SETBACK = 1; // (by tier: a chunk's side, the smallest footprint built (m2), how far the towns are seen; the gravel beside a road, and how far beyond it a house keeps: src/setback.js)
  static constexpr double NOW = 3500, SIDE = 100; static const int SOME = 16; // (m: chunks this near the start are built with the World; how far from its chunk's square a building may reach; buildings a go, between looks at the clock)
  Solids S; Homes* H; Row<i32> on, line, built; Row<vil::Mesh> raw; double ms, seen[2]; i32 cur, left, open, tier; bool saw, going; // (on: each chunk's number in H, -1 not begun; built: those with something in them, as they were finished; load: what the setbacks took of them (WORK) with the World; cur: the one being made, -1 none; open: how many there are left to begin; seen, saw: where the camera was when what is in its reach was last looked for; going: some of that is still to be made)

  // the streets the houses stand back from (roadside.h)
  static void streets(const nature::Roadside& S) {
    VL.STREETS.n = 0; vil::Mark m(vil::T); double *x = vil::mk<double>(vil::T, S.P + 1), *z = vil::mk<double>(vil::T, S.P + 1); { double *X = x, *Z = z; S.points([&](int, double a, double b) { *X++ = a; *Z++ = b; }); }
    for (int k = 0, at = 0, u = 0; k < S.R; at += S.n[k++]) { const u8 h = S.how[k]; const int n = S.n[k]; while (u < S.up && S.off[u] < (u32)at) u++; if (h & nature::Roadside::FREE || n < 1) continue; int v = u;
      vil::street(x + at, z + at, n, S.wide[k] / 100.0 / 2 + VERGE, SETBACK, h & nature::Roadside::SHUT, h & nature::Roadside::END0, h & nature::Roadside::END1, [&](int i) { while (v < S.up && S.off[v] < (u32)(at + i)) v++; return v < S.up && S.off[v] == (u32)(at + i); }); }
  }
  // the marina's ground (src/sites.js marinaPatch): its place, its shore's way, its rectangle in its own frame (x along the shore, z out over the water); false: none here
  static bool marina(const nature::PlaceData* D, double* o) {
    double x = 0, z = 0, side = 0, sx = 0, sz = 1; if (!D->spot.marina || !nature::Sites::pinned("marinas", D->id, [&](::Json& J, ::Json::Str k) { if (k.is("x")) x = J.num(); else if (k.is("z")) z = J.num(); else if (k.is("side")) side = J.num(); else if (k.is("s")) J.obj([&](::Json::Str a) { if (a.is("x")) sx = J.num(); else if (a.is("z")) sz = J.num(); else J.skip(); }); else J.skip(); })) return false;
    const double yaw = jatan2(sx, sz); o[0] = x; o[1] = z; o[2] = fcos(yaw); o[3] = fsin(yaw); if (D->spot.river) { o[4] = -24; o[5] = 46; o[6] = -22; o[7] = 2; } else { o[4] = lo(side * 16 - 8, -4); o[5] = hi(side * 16 + 8, 4); o[6] = -24; o[7] = 4; } return true;
  }
  static bool onPatch(const double* p, vil::Ring R, double pad = 3) {
    const auto in = [&](double x, double z) { const double dx = x - p[0], dz = z - p[1], a = dx * p[2] - dz * p[3], b = dx * p[3] + dz * p[2]; return a > p[4] - pad && a < p[5] + pad && b > p[6] - pad && b < p[7] + pad; };
    double cx = 0, cz = 0; for (int k = 0; k < R.n; k++) { if (in(R.p[k].x, R.p[k].z)) return true; cx += R.p[k].x; cz += R.p[k].z; } return R.n > 0 && in(cx / R.n, cz / R.n);
  }
  static bool field(double x, double z) { if (MAPD.real) return ::plan::within(x, z, 0, 4, MAPD.real); for (const ::plan::Rect& r : ::plan::KEEP) if (x > r.x0 - ::plan::KEEP_BUILDING && x < r.x1 + ::plan::KEEP_BUILDING && z > r.z0 - ::plan::KEEP_BUILDING && z < r.z1 + ::plan::KEEP_BUILDING) return true; return false; }

  // (its streets: streets()'s, its own from here)
  void make(const nature::PlaceData* D, int tier_, double wl) {
    const nature::Houses& B = D->houses; const auto& at = D->spot; vil::tables(); memset((void*)this, 0, sizeof *this); cur = making = -1; tier = tier_; H = hmNew(tier); H->came = [](void* t, int c) { ((Towns*)t)->arrived(c); }; H->whom = this; S.deep = 2; S.homes = &V;
    V.head = B.head.p; V.start = B.start.p; V.pts = B.pts.p; V.nB = B.n(); V.chunk = CHUNK[tier]; V.wl = wl; V.minA = LEAST[tier]; V.seed0 = at.seed * 5 + 3; V.style = at.style; V.low = !tier; V.M.det = tier >= 2; V.M.whole = (TOWN_HOW & TOWN_WHOLE) != 0; V.S = &S; V.ppts = B.ends.p; V.real = D->more ? &D->more->homes : 0;
    V.nLodge = at.nLodge; for (int k = 0; k < at.nLodge; k++) { nature::localOf(*D, at.lodge[k], V.lodge[k]); V.lodge[k][2] = at.lodge[k][2]; }
    for (int k = 0; k < B.wide.n; k++) { const i32* p = B.pier.p + k * 3; bool off = p[2] < 2; for (int i = p[1]; i < p[1] + p[2]; i++) off = off || field(B.ends.p[i * 2], B.ends.p[i * 2 + 1]); if (!off) V.piers.push({B.wide.p[k], p[0], p[1], p[2]}); }
    VL.RD.reset(); vil::indexSegs(VL.RD, V.roads, V.segs = VL.STREETS.p, VL.STREETS.n / 10, SETBACK); VL.STREETS = Row<double>(); V.look();
    double p[8]; const bool sea = marina(D, p); for (int i = 0; i < V.nB; i++) { if (V.off[i]) continue; const double x = V.mid[i * 2], z = V.mid[i * 2 + 1]; vil::Mark m(vil::T); if (field(x, z) || (sea && ab(x - p[0]) < 1000 && ab(z - p[1]) < 1000 && onPatch(p, V.ringOf(i)))) V.off[i] = 1; }
    V.sort(); open = V.blocks.n; for (int k = 0; k < open; k++) on.push(-1);
  }
  // ---- building
  void begin(int k) { finish(); while (making >= 0) dressing(); V.begin(k); on.p[k] = H->chunk(k); cur = k; left = 1; open--; }
  // ---- those near by, dressed
  static double off(const Cell& c, double x, double z) { const double dx = hi(0, hi(c.x - x, x - c.x - CELL)), dz = hi(0, hi(c.z - z, z - c.z - CELL)); return dx * dx + dz * dz; }
  // the houses of the chunk just made, by cell
  void sorted(const vil::Block& b) {
    while (worn.n < V.recs.n) worn.push({-1, 0, 0, 0, 0}); if (!DRESSED[tier]) return; const int m = (int)(V.chunk / CELL); const double x0 = b.i * V.chunk, z0 = b.j * V.chunk; const auto at = [&](int k) { const vil::Rec& R = V.recs.p[k]; return (int)lo(m - 1, hi(0, fl((R.z - z0) / CELL))) * m + (int)lo(m - 1, hi(0, fl((R.x - x0) / CELL))); };
    vil::Mark mk(vil::T); i32* cnt = vil::mk0<i32>(vil::T, m * m + 1); bool any = false; for (int k = V.rec0; k < V.recs.n; k++) if (V.recs.p[k].flags & vil::RF_REAL) { cnt[at(k)]++; any = true; } if (!any) return;
    for (int q = 0; q < m * m; q++) if (cnt[q]) { const Cell c = {celled.n, 0, -1, 0, 0, x0 + q % m * CELL, z0 + q / m * CELL}; for (int k = V.rec0; k < V.recs.n; k++) if (V.recs.p[k].flags & vil::RF_REAL && at(k) == q) { celled.push(k); worn.p[k].cell = cells.n; } cells.push(c); cells.p[cells.n - 1].n = celled.n - c.first; }
  }
  // some of the cell being written
  void dressing() {
    Cell& c = cells.p[making]; vil::Mesh& M = V.M; if (madeN < c.n) { for (int go = A_GO; go && madeN < c.n; go--, madeN++) { vil::Mark m(vil::T); const int k = celled.p[c.first + madeN]; const vil::Rec& R = V.recs.p[k]; Worn& w = worn.p[k]; w.first = M.n; w.y = R.base; V.dress = &R; V.house(R.src); V.dress = 0; w.n = M.n - w.first; } return; }
    if (c.h < 0) c.h = H->guest((int)(M.n / 32768) + 2); while (V.pack()) H->take(c.h, V.P); H->done(c.h); c.made = 1; making = -1;
    for (int i = c.first; i < c.first + c.n; i++) { const int k = celled.p[i]; Worn& w = worn.p[k]; if (!w.n) continue; if (const double d = (double)V.recs.p[k].base - w.y) H->shift(c.h, (int)w.first, (int)w.n, d); if (w.val) H->flag(c.h, (int)w.first, (int)w.n, w.val); } if (!H->C.p[c.h].n) c.made = 2; // (2: nothing in it: not tried again)
  }
  void light(int k, int val) { const vil::Rec& R = V.recs.p[k]; if (R.n) H->flag(on.p[R.chunk], (int)R.first, (int)R.n, val); }
  // (homes.h, as a cell's mesh is sent) its light houses hidden
  void arrived(int h) { for (int q = 0; q < cells.n; q++) if (cells.p[q].h == h) { Cell& c = cells.p[q]; c.in = 1; for (int i = c.first; i < c.first + c.n; i++) if (worn.p[celled.p[i]].n) light(celled.p[i], GONE); return; } }
  void undress(Cell& c) { if (c.in) for (int i = c.first; i < c.first + c.n; i++) if (const int k = celled.p[i]; worn.p[k].n) light(k, worn.p[k].val); c.in = c.made = 0; H->part_(c.h, false); }
  // the nearest within reach that isn't dressed, -1: none
  int bare(double x, double z) const { const double r = DRESSED[tier]; double best = r * r; int o = -1; if (r) for (int q = 0; q < cells.n; q++) if (const Cell& c = cells.p[q]; !c.made && !(c.h >= 0 && H->parting(c.h))) if (const double d = off(c, x, z); d < best) { best = d; o = q; } return o; }
  // round (x, z), up to most ms of work: whether there's more
  bool dressed(double x, double z, double most) {
    if (cur >= 0 || !DRESSED[tier]) return false; const double t = p_clock(), r = DRESSED[tier] + KEEP_ON; for (int q = 0; q < cells.n; q++) if (cells.p[q].made == 1 && off(cells.p[q], x, z) > r * r) undress(cells.p[q]);
    for (;;) { if (making < 0) { const int q = bare(x, z); if (q < 0) return false; making = q; madeN = 0; V.packed = 0; V.M.clear(); V.M.det = tier >= 2; V.M.whole = (TOWN_HOW & TOWN_WHOLE) != 0; } dressing(); if (p_clock() - t >= most) return true; }
  }
  // building k: 0 whole, a row of the damage table, GONE
  void suffer(int k, int val) { if (k >= worn.n || worn.p[k].cell < 0) { light(k, val); return; } Worn& w = worn.p[k]; const Cell& c = cells.p[w.cell]; w.val = (u8)val; if (!c.in || !w.n) light(k, val); if (c.made && w.n) H->flag(c.h, (int)w.first, (int)w.n, val); }

  // some of the chunk being made; true: it is done
  bool some() {
    if (left) { left = V.run(SOME); if (!left && (TOWN_HOW & TOWN_KEEP)) keep(); return false; }
    if (V.pack()) { H->take(on.p[cur], V.P); return false; }
    const vil::Block& b = V.blocks.p[cur]; if (H->done(on.p[cur])) built.push(cur); sorted(b); cur = -1; if (!open) { V.M.free(); hfree(V.lvl); V.lvl = 0; } /* (nothing left to build: its room given back) */
    if (MAP.on) { const double r = V.chunk / 2 + 300, W = squares::SIDE_M, x0 = b.i * V.chunk - r, z0 = b.j * V.chunk - r, x1 = x0 + V.chunk + 2 * r, z1 = z0 + V.chunk + 2 * r; bool in = false; for (double c = fl(z0 / W); c * W < z1 && !in; c++) for (double a = fl(x0 / W); a * W < x1 && !in; a++) { const squares::Slot* s = squares::slot(a, c); in = s && (s->n || s->f); } if (in) relay(x0, z0, x1, z1); } // (the squares already in under it)
    return true;
  }
  void finish() { const double t = p_clock(); while (cur >= 0 && !some()) {} ms += p_clock() - t; }
  // the chunks within r of (x, z), up to most ms of work, nearest first: whether there's more
  bool step(double x, double z, double r, double most) {
    const double t = p_clock(); bool asked = false, more = false; int k = 0;
    for (;;) { if (cur < 0) { if (!asked) { asked = true; line.n = 0; if (open) { V.wanted(x, z, r); for (int q = 0; q < V.out.n; q++) line.push(V.out.p[q]); } } while (k < line.n && on.p[line.p[k]] >= 0) k++; if (k >= line.n) break; begin(line.p[k++]); } some(); if (p_clock() - t >= most) { more = true; break; } }
    ms += p_clock() - t; return more;
  }
  // round the camera at (x, z): is there something newly in its reach to be made (more, till it says no)? Looked for again once it has moved 100 m
  bool near(double x, double z) { const double dx = x - seen[0], dz = z - seen[1]; if (going || (saw && dx * dx + dz * dz < 1e4)) return false; saw = true; seen[0] = x; seen[1] = z; return going = cur >= 0 || making >= 0 || bare(x, z) >= 0 || stale(x, z) || (open && V.wanted(x, z, VIEW[tier] + CHUNK[tier])); }
  bool stale(double x, double z) const { const double r = DRESSED[tier] + KEEP_ON; for (int q = 0; q < cells.n; q++) if (cells.p[q].made == 1 && off(cells.p[q], x, z) > r * r) return true; return false; }
  bool more(double most) { const double t = p_clock(); if (dressed(seen[0], seen[1], most) || (most -= p_clock() - t) <= 0) return going = true; return going = step(seen[0], seen[1], VIEW[tier] + CHUNK[tier], most) || bare(seen[0], seen[1]) >= 0; } // (what was just made may be near)
  // all that could stand within r of (x, z), now: something is there
  void need(double x, double z, double r) {
    if (!open && cur < 0) return; r += SIDE; const double M = V.chunk; const int i0 = (int)fl((x - r) / M), i1 = (int)fl((x + r) / M), j0 = (int)fl((z - r) / M), j1 = (int)fl((z + r) / M);
    for (int k = 0; k < V.blocks.n; k++) { const vil::Block& b = V.blocks.p[k]; if (on.p[k] < 0 && b.i >= i0 && b.i <= i1 && b.j >= j0 && b.j <= j1) begin(k); } finish();
  }
  // a square of the ground came in: the houses on it moved up or down onto it (V.out: which, V.dy: by how much)
  int relay(double x0, double z0, double x1, double z1) {
    const int n = V.settle(x0, z0, x1, z1); for (int i = 0; i < n; i++) { const vil::Rec& R = V.recs.p[V.out.p[i]]; H->shift(on.p[R.chunk], (int)R.first, (int)R.n, V.dy.p[i]); if (const int k = V.out.p[i]; k < worn.n && worn.p[k].cell >= 0) if (const Cell& c = cells.p[worn.p[k].cell]; c.made == 1 && worn.p[k].n) H->shift(c.h, (int)worn.p[k].first, (int)worn.p[k].n, V.dy.p[i]); if (R.chunk < raw.n && raw.p[R.chunk].n) for (u32 v = R.first; v < R.first + R.n; v++) raw.p[R.chunk].pos[v * 3 + 1] += V.dy.p[i]; } return n;
  }
  void keep() { // (the vertices of the chunk just written)
    while (raw.n <= cur) raw.push({}); const vil::Mesh& M = V.M; vil::Mesh& K = raw.p[cur]; K.n = M.n; K.ni = M.ni; const auto of = [](auto*& to, const auto* p, u32 n) { to = (__typeof__(to))halloc(n * sizeof(*p) + 4); memcpy(to, p, n * sizeof(*p)); };
    of(K.pos, M.pos, M.n * 3); of(K.uv, M.uv, M.n * 2); of(K.nor, M.nor, M.n * 3); of(K.col, M.col, M.n * 3); of(K.atl, M.atl, M.n * 4); of(K.idx, M.idx, M.ni); const Row<u32>* R[3] = {&M.near, &M.far, &M.sh}; Row<u32>* O[3] = {&K.near, &K.far, &K.sh}; for (int q = 0; q < 3; q++) for (int k = 0; k < R[q]->n; k++) O[q]->push(R[q]->p[k]);
  }
  static Towns* of(const Village* v) { return (Towns*)v; } // (a village is only ever a Towns' first part)
};
static_assert(__builtin_offsetof(Towns, V) == 0);
static void villageSuffer(const Village* v, int k, int val) { Towns::of(v)->suffer(k, val); } // (touch.h: a building damaged)
// (hits.h) every chunk that could reach within r of (x, z) built now
static void villageNeed(const Village* v, double x, double z, double r) { Towns::of(v)->need(x, z, r); }

// the towns of this World's place, those round where it starts built (it starts nowhere: all)
void Making::houses() {
  towns = (Towns*)halloc(sizeof(Towns)); Towns::streets(data->more->side); towns->make(data, tier, wl);
  { const auto& F = data->more->side.feet[tier]; towns->V.foot = F.house; towns->V.feet = F.y; towns->V.nFeet = F.n; }
  if (of & OF_START) { towns->step(startX, startZ, Towns::NOW, INF); towns->dressed(startX, startZ, INF); } else towns->step(0, 0, 1e9, INF); if (vil::facFull) stop("facade programs: table full", "");
}
}
using game::Towns;
EX(vlHow) void vlHow(int how) { game::TOWN_HOW = how; }
// the towns the World's build made: the village (village.h; its boxes, what draws it: vlParts); 0: none
EX(vlTowns) Towns* vlTowns() { return thePlace->making ? thePlace->making->towns : 0; }
EX(vlParts) const double* vlParts(Towns* T) { static double o[6]; const double v[6] = {(double)(uptr)&T->S, (double)(uptr)T->H, (double)T->built.n, (double)(uptr)T->built.p, (double)T->open, T->ms}; memcpy(o, v, sizeof o); return o; }
EX(vlStep) int vlStep(Towns* T, double x, double z, double r, double ms) { const int more = T->step(x, z, r, ms); return game::vil::facFull ? -1 : more; } // (-1: no more room for the ways its walls are put together)
EX(vlNear) int vlNear(Towns* T, double x, double z) { return T->near(x, z); }
EX(vlMore) int vlMore(Towns* T, double ms) { const int more = T->more(ms); return game::vil::facFull ? -1 : more; } // (what vlNear found: some of it, for ms; -1 as vlStep)
EX(vlNeed) void vlNeed(Towns* T, double x, double z, double r) { T->need(x, z, r); }
EX(vlRelay) int vlRelay(Towns* T, double x0, double z0, double x1, double z1) { T->finish(); return T->relay(x0, z0, x1, z1); }
EX(vlSuffer) void vlSuffer(Towns* T, int k, int v) { T->suffer(k, v); } // (the tests': building k damaged, as touch.h has it)
EX(vlOut) const i32* vlOut(const Towns* T) { return T->V.out.p; }
EX(vlDy) const float* vlDy(const Towns* T) { return T->V.dy.p; }
EX(vlPlace) const double* vlPlace(const Towns* T, int k) { static double o[3]; const auto& c = T->H->C.p[T->on.p[k]]; o[0] = c.x; o[1] = c.z; o[2] = c.r; return o; } // (a chunk's middle, how far round it)
EX(vlRaw) const game::vil::Mesh* vlRaw(const Towns* T, int k) { return k < T->raw.n && T->raw.p[k].n ? T->raw.p + k : 0; }
// over: all but what draws them (homes.h), which its layer may still have
EX(vlEnd) void vlEnd(Towns* T) {
  if (thePlace->making && thePlace->making->towns == T) thePlace->making->towns = 0; auto& V = T->V; V.M.free(); hfree(V.lvl); hfree(V.segs); hfree(V.mid); hfree(V.off); hfree(V.piers.p); hfree(V.spans.p); hfree(V.blocks.p); hfree(V.order.p); hfree(V.out.p); hfree(V.recs.p); hfree(V.fps.p); hfree(V.dy.p); T->S.free(); hfree(T->on.p); hfree(T->line.p); hfree(T->built.p); hfree(T->cells.p); hfree(T->celled.p); hfree(T->worn.p); T->H->came = 0; for (int k = 0; k < T->raw.n; k++) T->raw.p[k].free(); hfree(T->raw.p); hfree(T);
}

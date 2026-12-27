// The houses of a place with no city, made with its World (place.h buildTowns): what stands where is read of the map (placeData.h Houses), set back from the network's streets, left out where the game's own airport
// or marina is; those round where the flight starts are built then, the rest a chunk at a time as the camera comes near them or something runs into one (villageNeed: hits.h). How a house is made: village.h; how
// they are drawn: homes.h; what is solid of them: solids.h. All of it is the World's own, and goes with it
#pragma once
#include "placeTrees.h"
namespace game {
// what the tools set before a World is made: KEEP each chunk's vertices kept as they were written too (Towns::raw), WHOLE no wall cut into plain pieces (cityMesh.h)
enum { TOWN_KEEP = 1, TOWN_WHOLE = 2 }; static i32 TOWN_HOW = 0;
struct Towns {
  static constexpr double CHUNK[4] = {1000, 2000, 2000, 2000}, LEAST[4] = {60, 25, 0, 0}, VIEW[4] = {4500, 8000, 14000, 15000}, VERGE = 1.5, SETBACK = 1; // (by tier: a chunk's side, the smallest footprint built (m2), how far the towns are seen; the gravel beside a road, and how far beyond it a house keeps: src/setback.js)
  static constexpr double NOW = 3500, SIDE = 100; static const int SOME = 16; // (m: chunks this near the start are built with the World; how far from its chunk's square a building may reach; buildings a go, between looks at the clock)
  Village V; Solids S; Homes* H; Row<i32> on, line, built; Row<vil::Mesh> raw; double load[4], ms, seen[2]; i32 cur, left, open, tier; bool saw, going; // (on: each chunk's number in H, -1 not begun; built: those with something in them, as they were finished; load: what the setbacks took of them (WORK) with the World; cur: the one being made, -1 none; open: how many there are left to begin; seen, saw: where the camera was when what is in its reach was last looked for; going: some of that is still to be made)

  // the streets the houses stand back from, of the World's network as it lies in its own place
  static void streets(const roadnet::Net& n) {
    int np = 0; for (int k = 0; k < n.R; k++) np = n.pi[k] >= np ? n.pi[k] + 1 : np; vil::Mark m(vil::T); double* half = vil::mk<double>(vil::T, np + 1); u8* how = vil::mk<u8>(vil::T, np + 1);
    for (int p = 0; p < np; p++) { const roadnet::Prop& q = n.pr[p]; half[p] = q.f() & (roadnet::P_RAIL | roadnet::P_MINOR) ? -1 : q.width / 2 + VERGE; how[p] = (q.f() & roadnet::P_CLOSED) != 0; } vlStreets(n.R, n.start, n.x, n.y, n.z, n.pf, n.any, n.jStart, n.jj, n.pi, half, how, SETBACK);
  }
  // the same, of a place that has let go of its network: what its roads left (roadside.h)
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
  static bool field(double x, double z) { for (const ::plan::Rect& r : ::plan::KEEP) if (x > r.x0 - ::plan::KEEP_BUILDING && x < r.x1 + ::plan::KEEP_BUILDING && z > r.z0 - ::plan::KEEP_BUILDING && z < r.z1 + ::plan::KEEP_BUILDING) return true; return false; }

  // (its streets: vlStreets's, its own from here)
  void make(const nature::PlaceData* D, int tier_, double wl) {
    const nature::Houses& B = D->houses; const auto& at = D->spot; vil::tables(); memset((void*)this, 0, sizeof *this); cur = -1; tier = tier_; H = hmNew(tier); S.deep = 2; S.homes = &V;
    V.head = B.head.p; V.start = B.start.p; V.pts = B.pts.p; V.nB = B.n(); V.chunk = CHUNK[tier]; V.wl = wl; V.minA = LEAST[tier]; V.seed0 = at.seed * 5 + 3; V.style = at.style; V.low = !tier; V.M.det = tier >= 2; V.M.whole = (TOWN_HOW & TOWN_WHOLE) != 0; V.S = &S; V.ppts = B.ends.p;
    V.nLodge = at.nLodge; for (int k = 0; k < at.nLodge; k++) { nature::localOf(*D, at.lodge[k], V.lodge[k]); V.lodge[k][2] = at.lodge[k][2]; }
    for (int k = 0; k < B.wide.n; k++) { const i32* p = B.pier.p + k * 3; bool off = p[2] < 2; for (int i = p[1]; i < p[1] + p[2]; i++) off = off || field(B.ends.p[i * 2], B.ends.p[i * 2 + 1]); if (!off) V.piers.push({B.wide.p[k], p[0], p[1], p[2]}); }
    VL.RD.reset(); vil::indexSegs(VL.RD, V.roads, V.segs = VL.STREETS.p, VL.STREETS.n / 10, SETBACK); VL.STREETS = Row<double>(); V.look();
    double p[8]; const bool sea = marina(D, p); for (int i = 0; i < V.nB; i++) { if (V.off[i]) continue; const double x = V.mid[i * 2], z = V.mid[i * 2 + 1]; vil::Mark m(vil::T); if (field(x, z) || (sea && ab(x - p[0]) < 1000 && ab(z - p[1]) < 1000 && onPatch(p, V.ringOf(i)))) V.off[i] = 1; }
    V.sort(); open = V.blocks.n; for (int k = 0; k < open; k++) on.push(-1);
  }
  // ---- building
  void begin(int k) { finish(); V.begin(k); on.p[k] = H->chunk(k); cur = k; left = 1; open--; }
  // some of the chunk being made; true: it is done
  bool some() {
    if (left) { left = V.run(SOME); if (!left && (TOWN_HOW & TOWN_KEEP)) keep(); return false; }
    if (V.pack()) { H->take(on.p[cur], V.P); return false; }
    const vil::Block& b = V.blocks.p[cur]; if (H->done(on.p[cur])) built.push(cur); cur = -1; if (!open) { V.M.free(); hfree(V.lvl); V.lvl = 0; } /* (nothing left to build: its room given back) */
    if (Laying* L = theLaying()) { bool in = false; for (int k = 0, n = L->s->n * L->s->n; k < n && !in; k++) in = L->C[k].on; const double r = V.chunk / 2 + 300 + L->s->S; if (in) relay(b.i * V.chunk - r, b.j * V.chunk - r, (b.i + 1) * V.chunk + r, (b.j + 1) * V.chunk + r); } // (chunks of the layout already in under it)
    if (MAP.on) { const double r = V.chunk / 2 + 300, W = squares::SIDE_M, x0 = b.i * V.chunk - r, z0 = b.j * V.chunk - r, x1 = x0 + V.chunk + 2 * r, z1 = z0 + V.chunk + 2 * r; bool in = false; for (double c = fl(z0 / W); c * W < z1 && !in; c++) for (double a = fl(x0 / W); a * W < x1 && !in; a++) { const squares::Slot* s = squares::slot(a, c); in = s && (s->n || s->f); } if (in) relay(x0, z0, x1, z1); } // (and the new ground's squares)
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
  bool near(double x, double z) { const double dx = x - seen[0], dz = z - seen[1]; if (going || (saw && dx * dx + dz * dz < 1e4)) return false; saw = true; seen[0] = x; seen[1] = z; return going = cur >= 0 || (open && V.wanted(x, z, VIEW[tier] + CHUNK[tier])); }
  bool more(double most) { return going = step(seen[0], seen[1], VIEW[tier] + CHUNK[tier], most); }
  // all that could stand within r of (x, z), now: something is there
  void need(double x, double z, double r) {
    if (!open && cur < 0) return; r += SIDE; const double M = V.chunk; const int i0 = (int)fl((x - r) / M), i1 = (int)fl((x + r) / M), j0 = (int)fl((z - r) / M), j1 = (int)fl((z + r) / M);
    for (int k = 0; k < V.blocks.n; k++) { const vil::Block& b = V.blocks.p[k]; if (on.p[k] < 0 && b.i >= i0 && b.i <= i1 && b.j >= j0 && b.j <= j1) begin(k); } finish();
  }
  // a baked layout chunk's surface came in: the houses on it moved up or down onto it (V.out: which, V.dy: by how much)
  int relay(double x0, double z0, double x1, double z1) {
    const int n = V.settle(x0, z0, x1, z1); for (int i = 0; i < n; i++) { const vil::Rec& R = V.recs.p[V.out.p[i]]; H->shift(on.p[R.chunk], (int)R.first, (int)R.n, V.dy.p[i]); if (R.chunk < raw.n && raw.p[R.chunk].n) for (u32 v = R.first; v < R.first + R.n; v++) raw.p[R.chunk].pos[v * 3 + 1] += V.dy.p[i]; } return n;
  }
  void keep() { // (the vertices of the chunk just written)
    while (raw.n <= cur) raw.push({}); const vil::Mesh& M = V.M; vil::Mesh& K = raw.p[cur]; K.n = M.n; K.ni = M.ni; const auto of = [](auto*& to, const auto* p, u32 n) { to = (__typeof__(to))halloc(n * sizeof(*p) + 4); memcpy(to, p, n * sizeof(*p)); };
    of(K.pos, M.pos, M.n * 3); of(K.uv, M.uv, M.n * 2); of(K.nor, M.nor, M.n * 3); of(K.col, M.col, M.n * 3); of(K.atl, M.atl, M.n * 4); of(K.idx, M.idx, M.ni); const Row<u32>* R[3] = {&M.near, &M.far, &M.sh}; Row<u32>* O[3] = {&K.near, &K.far, &K.sh}; for (int q = 0; q < 3; q++) for (int k = 0; k < R[q]->n; k++) O[q]->push(R[q]->p[k]);
  }
  static Towns* of(const Village* v) { return (Towns*)v; } // (a village is only ever a Towns' first part)
};
static_assert(__builtin_offsetof(Towns, V) == 0);
// (hits.h) every chunk that could reach within r of (x, z) built now
static void villageNeed(const Village* v, double x, double z, double r) { Towns::of(v)->need(x, z, r); }

// the towns of this World's place, those round where it starts built (it starts nowhere: all)
void Making::houses() {
  towns = (Towns*)halloc(sizeof(Towns)); const double w0[4] = {vil::WORK.index, vil::WORK.tests, vil::WORK.cells, vil::WORK.verts}; if (net) Towns::streets(net->roads.n); else if (aside()) Towns::streets(data->more->side); towns->make(data, tier, wl);
  if (aside()) { const auto& F = data->more->side.feet[tier]; towns->V.foot = F.house; towns->V.feet = F.y; towns->V.nFeet = F.n; }
  if (of & OF_START) towns->step(startX, startZ, Towns::NOW, INF); else towns->step(0, 0, 1e9, INF); const double w1[4] = {vil::WORK.index, vil::WORK.tests, vil::WORK.cells, vil::WORK.verts}; for (int k = 0; k < 4; k++) towns->load[k] = w1[k] - w0[k]; if (vil::facFull) stop("facade programs: table full", "");
}
}
using game::Towns;
EX(vlHow) void vlHow(int how) { game::TOWN_HOW = how; }
// the towns of a World whose roads the page has laid (the tools': their streets told first, vlStreets), else those its build made: the village (village.h; its boxes, what draws it: vlParts); 0: none
EX(vlTowns) Towns* vlTowns(int make) { if (!thePlace->making) return 0; Making& M = *thePlace->making; if (make && !M.towns) M.houses(); return M.towns; }
// (tools/bake/roadside.mjs: the ground's lowest and highest at the corners of each house, two each; grid: by the height grid alone, without the roads' own surface. -> how many houses)
EX(vlFeet) int vlFeet(Towns* T, int grid, double* o) { auto* const rs = GND.rs; if (grid) GND.rs = 0; for (int i = 0; i < T->V.nB; i++) { game::vil::Mark m(game::vil::T); T->V.stands(i, T->V.ringOf(i), o[i * 2], o[i * 2 + 1]); } GND.rs = rs; return T->V.nB; }
EX(vlParts) const double* vlParts(Towns* T) { static double o[10]; const double v[10] = {(double)(uptr)&T->S, (double)(uptr)T->H, (double)T->built.n, (double)(uptr)T->built.p, (double)T->open, T->ms, T->load[0], T->load[1], T->load[2], T->load[3]}; memcpy(o, v, sizeof o); return o; }
EX(vlStep) int vlStep(Towns* T, double x, double z, double r, double ms) { const int more = T->step(x, z, r, ms); return game::vil::facFull ? -1 : more; } // (-1: no more room for the ways its walls are put together)
EX(vlNear) int vlNear(Towns* T, double x, double z) { return T->near(x, z); }
EX(vlMore) int vlMore(Towns* T, double ms) { const int more = T->more(ms); return game::vil::facFull ? -1 : more; } // (what vlNear found: some of it, for ms; -1 as vlStep)
EX(vlNeed) void vlNeed(Towns* T, double x, double z, double r) { T->need(x, z, r); }
EX(vlRelay) int vlRelay(Towns* T, double x0, double z0, double x1, double z1) { T->finish(); return T->relay(x0, z0, x1, z1); }
EX(vlOut) const i32* vlOut(const Towns* T) { return T->V.out.p; }
EX(vlDy) const float* vlDy(const Towns* T) { return T->V.dy.p; }
EX(vlPlace) const double* vlPlace(const Towns* T, int k) { static double o[3]; const auto& c = T->H->C.p[T->on.p[k]]; o[0] = c.x; o[1] = c.z; o[2] = c.r; return o; } // (a chunk's middle, how far round it)
EX(vlRaw) const game::vil::Mesh* vlRaw(const Towns* T, int k) { return k < T->raw.n && T->raw.p[k].n ? T->raw.p + k : 0; }
// over: all but what draws them (homes.h), which its layer may still have
EX(vlEnd) void vlEnd(Towns* T) {
  if (thePlace->making && thePlace->making->towns == T) thePlace->making->towns = 0; auto& V = T->V; V.M.free(); hfree(V.lvl); hfree(V.segs); hfree(V.mid); hfree(V.off); hfree(V.piers.p); hfree(V.spans.p); hfree(V.blocks.p); hfree(V.order.p); hfree(V.out.p); hfree(V.recs.p); hfree(V.fps.p); hfree(V.dy.p); T->S.free(); hfree(T->on.p); hfree(T->line.p); hfree(T->built.p); for (int k = 0; k < T->raw.n; k++) T->raw.p[k].free(); hfree(T->raw.p); hfree(T);
}

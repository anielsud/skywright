// What stands about in a World, for whatever runs into it (src/hitsK.js is the page's side): the one place the vehicles, the traffic, people, the camera
// and falling buildings ask. HITS answers
//   at       what is at a point: a tree, a building, or something else solid
//   open     whether there's a way through a building there: a hole knocked in it, or it is coming down
//   walls    the walls near a point, as upright boxes: buildings, landmarks, the baked layout's retaining walls; tunnels: those down in a tunnel
//   stems    the tree trunks near a point, for someone on foot
//   fell     a tree knocked down; lower: a building's height, when it comes down; reset: all standing again
// Nothing is copied to ask it: the trees (kern/grove.h) and a city's buildings (kern/solids.h) are the session's, made by its module, and read where they
// lie in the memory both share; a village's, the wreck (kern/wreck.h) and the launch pad (kern/missions.h) are the World's own. So nothing here may add to
// the session's lists, or free anything of theirs: each module's heap keeps its own list of free blocks (kern/mem.h). Every one is taken away or given
// again by the page when it is freed or made anew (HitsK.look, before each call that could ask).
// The page is asked for what only it can work out, each once: an irregular building's own boxes (the street lines it is fitted to come with the layout), and what a
// building is made of when it is first damaged. (A village's chunk that nobody has come near yet is made here: kern/placeTowns.h need.)
#pragma once
#include "solids.h"
namespace grove { struct Grove; }
namespace game {
namespace vil { struct Village; }
struct Wreck; struct Launch;
struct Upright { double x, z, ux, uz, hl, hw, y0, y1; i32 id; u8 own, open; }; // (a wall's box. id: whose: those of one thing are never pushed into each other; own: one of several; open: there may be a way through)
struct Trunk { double x, y, z, r, h; };
struct Fell { i32 i, j, k; }; // (a tree: its cell, its number there; a lamp or a post of the new roads, parts.h: its square, -1 less its number there)
struct Nest { double x, z, ux, uz, r2, y0, y1; i32 first, n; }; struct Nook { double u0, u1, w0, w1, y0, y1; }; // (a small place with solid things on it, a helipad or the marina: looked at within r2 (squared), y0..y1; its boxes in its own frame)
enum { H_NONE, H_TREE, H_WALL, H_BUILDING }; // (H_BUILDING: one that can be knocked about; H_WALL: anything else solid)
struct Found { i32 what, k; Fell tree; }; // (k: which building; -2: a landmark or a bridge's deck; -1: none)
enum { H_MARK = 1 << 28, H_TUBE = 1 << 29, H_PART = 3 << 28, H_LAID = 1 << 30 }; // (Upright.id: a building's number, or from these up: a landmark's, a tunnel wall's, a placed part's (parts.h: by where it stands), a retaining wall's: its chunk's)
enum { A_PARTS = 1, A_LOOK }; // what the page is asked: building a's own boxes; what building a is made of, x its number in the wreck (into d: wall, roof, cell, glass, kind)
#ifdef __wasm__
IMPORT(hits) double p_hits(int what, double a, double x, double y, double z, double* d);
#else
extern "C" double p_hits(int, double, double, double, double, double*);
__attribute__((weak)) double p_hits(int, double, double, double, double, double*) { return 0; }
#endif
PAGE_ASK(double, hits, (int what, double a, double x, double y, double z, double* d), (what, a, x, y, z, d))
// (each in the header of what it asks)
static int groveHit(const grove::Grove* g, V3 p, int k, i32* cell); static void groveStems(const grove::Grove* g, double x, double z, double r, Vec<double>& V);
static int villageLacks(const vil::Village* v, double x0, double z0, double x1, double z1); static void villageNeed(const vil::Village* v, double x, double z, double r); static V3 villageMid(const vil::Village* v, int k);
static bool wreckOpen(const Wreck* w, int dk, V3 p); static bool wreckTop(const Wreck* w, V3 p); static bool padHit(const Launch* p, V3 at);

struct Hits {
  const grove::Grove* grove; Solids* town; const vil::Village* places; Wreck* wreck; const Launch* pad; i32 built; // (places: town is a village's, built as something comes near; built: all of it is)
  Solids marks, decks, tubes, laid; Row<double> deck; Row<Upright> tube; Row<Nest> spot; Row<Nook> nook; // (marks: the landmarks' boxes, dk: whose; decks, tubes: by 30 m and 50 m square, which of deck (7 numbers: two ends and half its width) and tube; laid: the baked layout's retaining walls, dk: whose chunk's)
  Row<Fell> felled; Row<i32> lows, ks; Row<Upright> got; Row<Trunk> stem; Row<Wall> mine; // (lows: the buildings lowered; the rest: the last answers)
  struct Met { i32 who, id; double t; } met[64]; i32 nMet, who; // (when a car last ran into a wall)

  // ---- buildings
  void need(double x0, double z0, double x1, double z1) { if (!places || built) return; const int q = villageLacks(places, x0, z0, x1, z1); if (!q) { return; } if (q < 0) { built = 1; return; } villageNeed(places, (x0 + x1) / 2, (z0 + z1) / 2, hi(x1 - x0, z1 - z0) / 2); }
  void know(int k) { const Stand& t = town->s.p[k]; if (t.odd && !t.known) m_hits(A_PARTS, k, 0, 0, 0, 0); } // (its own boxes in, if it has any)
  static bool within(const Stand& t, double x, double z) { if (!t.np) return true; for (int i = 0; i < t.np; i++) if (inBlock2(t.part[i], x, z)) return true; return false; }
  // the building p is in (-1: none, or a landmark is in the way: which: 1)
  int building(V3 p, bool& other) {
    other = marks.hit(p.x, p.y, p.z, true) >= 0 || under(p); if (other || !town) return -1; need(p.x, p.z, p.x, p.z);
    for (int k = town->hit(p.x, p.y, p.z, true); k >= 0; k = town->hit(p.x, p.y, p.z, false)) { if (!town->s.p[k].odd) return k; const int at = town->cur; know(k); town->cur = at; if (within(town->s.p[k], p.x, p.z)) return k; } return -1;
  }
  // the underside of a bridge's deck
  bool under(V3 p) {
    if (!deck.n || squares::here(p.x, p.z)) return false; /* (the new ground has its bridges in it: squares.h) */ const Solids::Square* c = decks.square((int)fl(p.x / 30), (int)fl(p.z / 30), false); if (!c) return false; double best = -INF;
    for (int e = 0; e < c->k.n; e++) { const double* s = deck.p + c->k.p[e] * 7; const double dx = s[3] - s[0], dz = s[5] - s[2], L = dx * dx + dz * dz, t = hi(0, lo(1, ((p.x - s[0]) * dx + (p.z - s[2]) * dz) / (L != 0 ? L : 1))), px = s[0] + dx * t - p.x, pz = s[2] + dz * t - p.z; if (px * px + pz * pz > s[6] * s[6]) continue; best = hi(best, s[1] + (s[4] - s[1]) * t); }
    return p.y < best - 0.4 && p.y > best - 3;
  }
  bool open(int id, V3 p) const { if (id >= H_MARK || !wreck || !town) return false; const int dk = town->s.p[id].dk; return dk >= 0 && wreckOpen(wreck, dk, p); }
  void lower(int k, double h) { Stand& t = town->s.p[k]; if (!t.low) { t.low = 1; t.was = t.h; lows.push(k); } t.h = h; }
  int lowered() const { int n = 0; if (town) for (int e = 0; e < lows.n; e++) n += town->s.p[lows.p[e]].low; return n; }
  // every building within r's squares: into ks
  const Row<i32>& close(double x, double z, double r) { ks.n = 0; if (!town) return ks; need(x - r, z - r, x + r, z + r); town->around(x, z, r, [&](int k, Stand&) { ks.push(k); }); return ks; }

  // ---- trees
  bool down(const Fell& t) const { for (int e = felled.n - 1; e >= 0; e--) if (felled.p[e].k == t.k && felled.p[e].i == t.i && felled.p[e].j == t.j) return true; return false; }
  bool fell(const Fell& t) { if (t.k < 0) { placed::Head* h = placed::at(t.i, t.j); if (!h || -1 - t.k >= h->n || h->pl()[-1 - t.k].down) return false; placed::down(*h, h->pl()[-1 - t.k]); return true; } if (down(t)) return false; felled.push(t); return true; } // (false: it was down already)

  void reset() { felled.n = 0; placed::stand(); if (town) for (int e = 0; e < lows.n; e++) { Stand& t = town->s.p[lows.p[e]]; if (t.low) { t.h = t.was; t.low = 0; } } lows.n = 0; }

  // ---- what p is in (need() first: a village's chunks round it)
  bool small(V3 p) const {
    for (int e = 0; e < spot.n; e++) { const Nest& s = spot.p[e]; const double dx = p.x - s.x, dz = p.z - s.z; if (dx * dx + dz * dz > s.r2 || p.y < s.y0 || p.y > s.y1) continue; const double u = dx * s.ux + dz * s.uz, w = -dx * s.uz + dz * s.ux;
      for (int i = s.first; i < s.first + s.n; i++) { const Nook& b = nook.p[i]; if (u > b.u0 && u < b.u1 && w > b.w0 && w < b.w1 && p.y > b.y0 && p.y < b.y1) return true; } } return false;
  }
  int at(V3 p, bool trees, Found& f) {
    f = {}; if (trees && grove) for (int k = 0; (k = groveHit(grove, p, k, &f.tree.i)) >= 0; k++) { f.tree.k = k; if (!felled.n || !down(f.tree)) return f.what = H_TREE; }
    if (trees && placed::has()) if (placed::Hit h; placed::inside(&p.x, 0.6, h)) { if (placed::partOf(*h.p).flags & placed::SOLID) { f.k = -2; return f.what = H_WALL; } f.tree = {h.h->a, h.h->c, -1 - (i32)(h.p - h.h->pl())}; return f.what = H_TREE; } // (a pier, a railing; a lamp, a post, a hydrant)
    bool other; f.k = building(p, other); if (other) { f.k = -2; return f.what = H_WALL; } if (f.k >= 0) return f.what = town->s.p[f.k].dk >= 0 ? H_BUILDING : H_WALL;
    return f.what = (wreck && wreckTop(wreck, p)) || (pad && padHit(pad, p)) || small(p) ? H_WALL : H_NONE;
  }

  // ---- the walls within r (in got; the last answer is gone)
  static bool far(double x, double z, double bx, double bz, double R) { return (bx - x) * (bx - x) + (bz - z) * (bz - z) > R * R; }
  Row<Upright>& walls(double x, double z, double r) {
    got.n = 0; if (town) {
      need(x - r, z - r, x + r, z + r); ks.n = 0; town->around(x, z, r, [&](int k, Stand& t) { if (t.h > 0.3 && !far(x, z, t.x, t.z, r + t.r)) ks.push(k); });
      for (int e = 0; e < ks.n; e++) { const int k = ks.p[e]; know(k); const Stand& t = town->s.p[k]; const u8 o = t.dk >= 0; if (!t.np) { got.push({t.x, t.z, t.ux, t.uz, t.hl, t.hw, t.y, t.y + t.h, k, 0, o}); continue; }
        for (int i = 0; i < t.np; i++) { const Block& b = t.part[i]; if (!far(x, z, b.x, b.z, r + hyp2(b.hl, b.hw))) got.push({b.x, b.z, b.ux, b.uz, b.hl, b.hw, t.y, t.y + t.h, k, 1, o}); } }
    }
    if (marks.count) { // (in the order they were given)
      ks.n = 0; marks.around(x, z, r, [&](int k, Stand& t) { if (!(t.h > 0.3) || far(x, z, t.x, t.z, r + t.r)) return; int e = ks.n; ks.push(k); for (; e && ks.p[e - 1] > k; e--) ks.p[e] = ks.p[e - 1]; ks.p[e] = k; });
      for (int e = 0; e < ks.n; e++) { const Stand& t = marks.s.p[ks.p[e]]; got.push({t.x, t.z, t.ux, t.uz, t.hl, t.hw, t.y, t.y + t.h, H_MARK + t.dk, t.odd, 0}); }
    }
    if (placed::has()) { static double d[128 * 8]; const int n = placed::walls(x, z, r, d, 128); for (int e = 0; e < n; e++) { const double* b = d + e * 8; const u32 h = ((u32)(i32)fl(b[0] * 100) * 73856093u ^ (u32)(i32)fl(b[1] * 100) * 19349663u ^ (u32)(i32)fl(b[6] * 100) * 83492791u) * 2654435761u; got.push({b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], H_PART + (i32)(h >> 4), 0, 0}); } }
    laid.around(x, z, r, [&](int, Stand& t) { if (!far(x, z, t.x, t.z, r + t.hl + t.hw)) got.push({t.x, t.z, t.ux, t.uz, t.hl, t.hw, t.y, t.y + t.h, H_LAID + t.dk, 0, 0}); });
    return got;
  }
  // and a tunnel's (clear: not after the rest)
  Row<Upright>& tunnels(double x, double z, double r, bool clear) {
    if (clear) got.n = 0; if (!tube.n || squares::here(x, z)) return got; /* (the new ground's tunnels: their walls are its faces, world.h squareHit) */ const double R = r + 12;
    for (int i = (int)fl((x - R) / 50); i <= (int)fl((x + R) / 50); i++) for (int j = (int)fl((z - R) / 50); j <= (int)fl((z + R) / 50); j++) if (const Solids::Square* c = tubes.square(i, j, false)) for (int e = 0; e < c->k.n; e++) { const Upright& b = tube.p[c->k.p[e]]; if ((b.x - x) * (b.x - x) + (b.z - z) * (b.z - z) < (R + b.hl) * (R + b.hl)) got.push(b); }
    return got;
  }
  Row<Trunk>& stems(double x, double z, double r) {
    stem.n = 0; if (placed::has()) { static double d[64 * 5]; const int n = placed::posts(x, z, r, d, 64); for (int e = 0; e < n; e++) stem.push({d[e * 5], d[e * 5 + 1], d[e * 5 + 2], d[e * 5 + 3], d[e * 5 + 4]}); } if (!grove) return stem; Vec<double> V; groveStems(grove, x, z, r, V); for (int e = 0; e < V.n; e += 8) { const double* d = V.p + e; if (felled.n && down({(i32)d[5], (i32)d[6], (i32)d[7]})) continue; stem.push({d[0], d[1], d[2], d[3], d[4]}); } return stem;
  }

  // down in a tunnel: under the ground and what is built on it (the new ground knows its tunnels: a road up on piers is none)
  static bool below(V3 p) { return squares::here(p.x, p.z) ? squares::tunnel(p.x, p.z, p.y) : p.y < envTop(p.x, p.z) - 3; }
  // ---- a car's: those it could meet in the next dt; down in a tunnel, under them, the tunnel's walls instead (#228). by: which vehicle
  void carWalls(Vehicle& A, double dt, int by) {
    A.B = 0; A.nWall = 0; const Head& h = A.h; if (h.isCar == 0 || h.dead != 0) return; const double r = h.radius + len(V3{h.vx, h.vy, h.vz}) * dt + 2; who = by;
    const Row<Upright>& L = below({h.xx, h.xy, h.xz}) ? tunnels(h.xx, h.xz, r, true) : walls(h.xx, h.xz, r); mine.n = 0;
    for (int e = 0; e < L.n; e++) { const Upright& b = L.p[e]; mine.push({b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1, (double)b.id, (double)b.own, since(by, b.id)}); } A.B = mine.p; A.nWall = mine.n;
  }
  double since(int by, int id) const { for (const Met& m : met) if (m.who == by && m.id == id) return m.t; return -1; }
  void meet(int id, double t) { for (Met& m : met) if (m.who == who && m.id == id) { m.t = t; return; } met[nMet] = {who, id, t}; nMet = (nMet + 1) & 63; } // (it counts for 0.3 s: far fewer than these)
};
OF_PLACE(Hits, theHits)
#define HITS ::game::theHits()
static bool wallOpen(double id, V3 p) { return HITS.open((int)id, p); }

// ---- the page's side
// what is the session's or the World's, each 0 when there's none
EX(hiGive) void hiGive(const grove::Grove* g, Solids* town, const vil::Village* places, Wreck* w, const Launch* pad) { if (HITS.town != town) { HITS.lows.n = 0; if (town) for (int k = 0; k < town->s.n; k++) if (town->s.p[k].low) HITS.lows.push(k); } /* (lowered through this module made before: still to go back) */ HITS.grove = g; HITS.town = town; HITS.places = places; HITS.wreck = w; HITS.pad = pad; HITS.built = 0; }
static void emptied(Solids& S) { S.free(); memset((void*)&S, 0, sizeof S); }
// the landmarks' boxes, instead of those there were: x, z, ux, uz, hl, hw, foot, height, whose, whether that has several
EX(hiMarks) void hiMarks(const double* d, int n) { emptied(HITS.marks); for (int k = 0; k < n; k++, d += 10) { const int e = HITS.marks.add(d, d[6], d[6] + d[7], 0, (int)d[8], d[9] != 0, -1, 0); HITS.marks.s.p[e].h = d[7]; } }
EX(hiDecks) void hiDecks(const double* d, int n) {
  emptied(HITS.decks); HITS.deck.n = 0; for (int k = 0; k < n * 7; k++) HITS.deck.push(d[k]);
  for (int k = 0; k < n; k++, d += 7) for (int i = (int)fl((lo(d[0], d[3]) - d[6]) / 30); i <= (int)fl((hi(d[0], d[3]) + d[6]) / 30); i++) for (int j = (int)fl((lo(d[2], d[5]) - d[6]) / 30); j <= (int)fl((hi(d[2], d[5]) + d[6]) / 30); j++) HITS.decks.square(i, j, true)->k.push(k);
}
EX(hiTubes) void hiTubes(const double* d, int n) { emptied(HITS.tubes); HITS.tube.n = 0; for (int k = 0; k < n; k++, d += 8) { HITS.tube.push({d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], H_TUBE + k, 0, 0}); HITS.tubes.square((int)fl(d[0] / 50), (int)fl(d[1] / 50), true)->k.push(k); } }
// the small places: s: x, z, ux, uz, r, y0, y1, how many boxes; b: those
EX(hiSpots) void hiSpots(const double* s, int n, const double* b) { HITS.spot.n = HITS.nook.n = 0; for (int k = 0; k < n; k++, s += 8) { HITS.spot.push({s[0], s[1], s[2], s[3], s[4] * s[4], s[5], s[6], HITS.nook.n, (i32)s[7]}); for (int i = 0; i < (int)s[7]; i++, b += 6) HITS.nook.push({b[0], b[1], b[2], b[3], b[4], b[5]}); } }
// a layout chunk's retaining walls, instead of those it had (S: n segments of `each` numbers, src/layout/walls.js SEG_N: its ends, its normal, its top and foot at each, how far out its faces are): a box along each, between its faces, foot to top
EX(hiLaid) void hiLaid(int chunk, const float* S, int n, int each) {
  HITS.laid.drop(chunk + 1); for (int k = 0; k < n; k++, S += each) {
    const double ax = S[0], az = S[1], bx = S[2], bz = S[3], l = hyp2(bx - ax, bz - az), mid = ((double)S[10] + S[11]) / 2; if (l < 1e-3) continue;
    const double b[6] = {(ax + bx) / 2 + S[4] * mid, (az + bz) / 2 + S[5] * mid, (bx - ax) / l, (bz - az) / l, l / 2 + 0.05, ((double)S[11] - S[10]) / 2}; HITS.laid.add(b, lo(S[7], S[9]), hi(S[6], S[8]), chunk + 1, chunk, false, -1, 0);
  }
}
EX(hiLaidAll) int hiLaidAll() { return HITS.laid.count; }
EX(hiLower) void hiLower(int k, double h) { HITS.lower(k, h); }
EX(hiReset) void hiReset() { HITS.reset(); }
// for a look from outside (the launch pad's place, tools and tests): O: what is there (H_*), which; a tree's cell and number. Walls: O: where; f: 1 tunnels too, 2 only those
EX(hiAt) int hiAt(double x, double y, double z, int trees) { Found f; HITS.at({x, y, z}, trees, f); FL.O[0] = f.what; FL.O[1] = f.k; FL.O[2] = f.tree.i; FL.O[3] = f.tree.j; FL.O[4] = f.tree.k; return f.what; }
EX(hiOpen) int hiOpen(int k, double x, double y, double z) { return HITS.open(k, {x, y, z}); }
EX(hiWalls) int hiWalls(double x, double z, double r, int f) { if (f != 2) HITS.walls(x, z, r); if (f) HITS.tunnels(x, z, r, f == 2); FL.O[0] = (double)(uptr)HITS.got.p; return HITS.got.n; }
EX(hiStems) int hiStems(double x, double z, double r) { areset(); HITS.stems(x, z, r); FL.O[0] = (double)(uptr)HITS.stem.p; return HITS.stem.n; }
EX(hiFell) int hiFell(int i, int j, int k) { return HITS.fell({i, j, k}); }
EX(hiCount) int hiCount(int q) { return q ? HITS.lowered() : HITS.felled.n; }
static_assert(sizeof(Upright) == 72);
}

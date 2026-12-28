/* A place's old lanes made into its squares' ways (kern/ways.h): the same streets, the same way driven, no map data of its own. tools/bake/layout_ways.sh runs it.
     lanes_ways <tools/bake/lanes_cut.mjs's file> <folder of the place's squares, n/ and f/ in it>      writes <folder>/t, and says what came of it
   Lanes     each old lane, where the old cars drove: beside its road's middle, a quarter of its width to the driver's right. Its heights are the stored ground's own (squares.h at), a point wherever that
             bends: LEVEL cm is the most a wheel is off it. Cut at the squares' borders; a piece under SHORT m stays with the one beside it.
   Junctions where three stretches of road or more meet. A lane ends where the old cars stopped (10 m short of the middle, or two fifths of a short one) and the next begins 6 m past it; a turn goes from
             one to the other. Turns to one lane, or within 1.9 m of each other, meet: first come, first served, as the old cars did it. Lights where the old roads have them (a city's crossroads), their
             post on the corner that src/signals.js chose. Nobody has a stop sign: there are none on the old roads.
             Junctions so near each other that the road between them can't hold a car (HOLDS m from line to line) are one: a turn goes right through, along that road. Apart, two cars could each stand in
             one of them and wait for the other to leave the next. (Not where there are lights: those let one lot out at a time.)
             A short lane from one junction to the next is driven no faster than lets a car stop on it (SLOWS m/s2, its own nose ROOM m): it tells the others that it comes only once it is on that lane
             (kern/driving.h gate), and one that couldn't stop any more ran into who had pulled out before that.
   Two       stretches that meet, or one that goes on: lane runs into lane, at the corner of their two lines.
   Ends      a street's end: a turn round into its other way. A one-way street that leads nowhere: its cars go there, out of sight.
   Walks     along the pavements there are, and over the road where a crossing is painted (the layout's circles, with a pavement on both sides).
   --city    FOLDER: the squares of the city these lanes lie round (New York's): where a lane is cut because the city has roads of its own from there on (lanes_cut.mjs --round: `cuts`), it runs into the city's lanes
             that begin there with nothing before them, and the city's that end there with nothing after them run into it: over JOIN m of road each of them goes from the one line to the other (several into one: they let
             each other in as wherever lanes run together, kern/driving.h). A city's square that a lane runs into, or that lies under one, is written with what the city's own file has and that: the numbers of all that
             was in it stay what they were.
   The ground must be stored under every road. A square that the game makes (kern/bare.h) has none by definition, since a road changes the ground it is on: one under a road means that squares and
   lanes are not of the same bake, and stops it. */
#include "../../kern/ways.h"
#include "../../kern/fmath.h"
#define WAYS_TYPED
#include "waysOut.h"
#include <dirent.h>
#include <set>
#include <sys/stat.h>
#include <tuple>
#include <unistd.h>
namespace placed { static void forget() {} }
extern "C" double p_clock() { return 0; }
using std::pair; using squares::SIDE_M;
static const double PI = 3.141592653589793, SHORT_M = 4, STOP = 10, OUT_M = 6, STEP_S = .5, FLAT_CM = 1.6, LEVEL = 1.2, CLEAR = 1.9, KERB_M = .1, PAVED = 1.8, JOIN = 60, SLOWS = 5, ROOM = 4, HOLDS = 7, HOLE = 12, HOLE_UP = 3;
static void die(const string& s) { fprintf(stderr, "lanes_ways: %s\n", s.c_str()); exit(1); }
static string slurp(const string& f) { FILE* h = fopen(f.c_str(), "rb"); if (!h) die(f + ": not there"); string o; char b[1 << 16]; size_t n; while ((n = fread(b, 1, sizeof b, h))) o.append(b, n); fclose(h); return o; }
static string gunzipped(const string& f) { gzFile g = gzopen(f.c_str(), "rb"); if (!g) die(f + ": not there"); string o; char b[1 << 16]; int n; while ((n = gzread(g, b, sizeof b)) > 0) o.append(b, (size_t)n); if (gzclose(g) != Z_OK || n < 0) die(f + ": broken"); return o; }
typedef pair<int, int> Sq; static Sq sqOf(double x, double z) { return {(int)fl(x / SIDE_M), (int)fl(z / SIDE_M)}; }
static string at_(Sq q) { return std::to_string(q.first) + ", " + std::to_string(q.second); }

struct P { double x, z, y, s; u8 on; }; typedef vector<P> Line_; /* (s: m along it; on: 1 a bridge's, 2 a tunnel's) */
static i32 cm(double v) { return (i32)std::lround(v * 100); }
/* what lies one over the other at a place, a face for each layer (its highest within .3 m, the road and not the paint on it); with nothing within a metre of y, what else lies beside it too: a seam under a cm wide, between points rounded to one, shows what is under it */
struct Layer { double y, cost; int kind; };
static vector<Layer> layers(double x, double z, double y) {
  vector<Layer> o; const auto look = [&](double X, double Z, bool any, bool more) { const squares::Head* h = squares::in(X, Z); if (h) squares::faces(h, X, Z, [&](const squares::Face& f) { if (!f.up || f.kind == squares::LAMP || (f.kind == squares::TUBE) != any) return; for (Layer& l : o) if (ab(l.y - f.y) < .3) { if (more) return; const bool fp = f.kind == squares::WHITE || f.kind == squares::YELLOW, lp = l.kind == squares::WHITE || l.kind == squares::YELLOW; if (fp == lp ? f.y > l.y : lp) l = {f.y, 0, (int)f.kind}; return; } o.push_back({f.y, 0, (int)f.kind}); }); };
  look(x, z, false, false); bool near = false; for (const Layer& l : o) near |= ab(l.y - y) < 1; if (!near) for (int k = 0; k < 8; k++) look(x + ((k & 1) * 2 - 1) * (k < 4 ? .02 : .05), z + ((k >> 1 & 1) * 2 - 1) * (k < 4 ? .02 : .05), false, true); if (o.empty()) look(x, z, true, false);
  if (o.empty()) { const Sq q = sqOf(x, z); die("a road at " + std::to_string(x) + ", " + std::to_string(z) + " on square " + at_(q) + ", which has no stored ground: the squares and the lanes are not of one bake (tools/bake/layout_squares.sh)"); } return o;
}
static double offRoad(int k) { return k == squares::ROAD || k == squares::DECK || k == squares::FLOOR || k >= squares::WHITE ? 0 : .3; }
static double height(double x, double z, double y, int* kind = 0) { const vector<Layer> o = layers(x, z, y); const Layer* b = &o[0]; for (const Layer& l : o) if (ab(l.y - y) < ab(b->y - y)) b = &l; if (kind) *kind = b->kind; return b->y; }
static void measure(Line_& L) { double s = 0; for (size_t i = 0; i < L.size(); i++) { if (i) s += hyp2(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z); L[i].s = s; } }
static P along(const Line_& L, double s) { size_t i = 0; while (i + 2 < L.size() && L[i + 1].s < s) i++; const P &a = L[i], &b = L[i + 1]; const double t = b.s > a.s ? clampd((s - a.s) / (b.s - a.s), 0, 1) : 0; return {a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t, s, a.on}; }
/* the stretch from s0 to s1, both ends in it; ground: a point every STEP_S m, on the ground */
static Line_ stretch(const Line_& L, double s0, double s1) { Line_ o{along(L, s0)}; for (const P& p : L) if (p.s > s0 + 1e-3 && p.s < s1 - 1e-3) o.push_back(p); o.push_back(along(L, s1)); return o; }
static Line_ ground(const Line_& L) { Line_ o; for (size_t i = 0; i + 1 < L.size(); i++) { const P &a = L[i], &b = L[i + 1]; const int n = (int)hi(1, std::ceil((b.s - a.s) / STEP_S)); for (int k = 0; k < n; k++) { const double t = (double)k / n; o.push_back({a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t, a.s + (b.s - a.s) * t, a.on}); } } o.push_back(L.back()); 
  vector<vector<Layer>> at_; for (const P& p : o) at_.push_back(layers(p.x, p.z, p.y));
  /* A hole in a bridge (two pieces of one, metres apart) has only what is far under it: up to HOLE m of that, between two places with something at about the road's height, are gone over straight */
  const auto by = [&](size_t i) { const Layer* b = 0; for (const Layer& l : at_[i]) if (ab(l.y - o[i].y) < HOLE_UP && (!b || ab(l.y - o[i].y) < ab(b->y - o[i].y))) b = &l; return b; };
  for (size_t i = 1; i + 1 < o.size(); i++) if (!by(i)) { size_t k = i; while (k + 1 < o.size() && !by(k)) k++; const Layer *a = by(i - 1), *b = by(k); if (a && b && o[k].s - o[i - 1].s < HOLE) { const double y0 = a->y, y1 = b->y; for (size_t q = i; q < k; q++) at_[q] = {{y0 + (y1 - y0) * (o[q].s - o[i - 1].s) / (o[k].s - o[i - 1].s), 0, squares::DECK}}; } i = k; }
  /* Which layer: the way through them that keeps to the old line's shape (the old lines are metres off the old ground here and there, so the nearest alone would hop from a road to the bridge over it), then nearest to it, then on tarmac */
  vector<vector<Layer>> A; vector<vector<int>> from; for (const P& p : o) { vector<Layer> l = at_[&p - &o[0]]; vector<int> f(l.size(), 0); for (size_t k = 0; k < l.size(); k++) { const double d = l[k].y - p.y; l[k].cost = .02 * ab(d) + .1 * offRoad(l[k].kind); if (A.empty()) continue; double best = 1e18; const vector<Layer>& w = A.back(); const double wy = o[A.size() - 1].y; for (size_t q = 0; q < w.size(); q++) if (const double c = w[q].cost + ab(d - (w[q].y - wy)); c < best) { best = c; f[k] = (int)q; } l[k].cost += best; } A.push_back(l); from.push_back(f); }
  int at = 0; for (size_t k = 0; k < A.back().size(); k++) if (A.back()[k].cost < A.back()[at].cost) at = (int)k; for (size_t i = o.size(); i--;) { const double y = A[i][at].y; at = from[i][at]; o[i].y = y; } return o; }
/* the points a line needs, in cm */
struct C3 { i32 x, z, y; bool operator==(const C3& o) const { return x == o.x && z == o.z && y == o.y; } };
static vector<C3> thin(const Line_& L) {
  const int n = (int)L.size(); vector<u8> keep(n, 0); keep[0] = keep[n - 1] = 1; vector<pair<int, int>> J{{0, n - 1}}; while (!J.empty()) { const auto [a, b] = J.back(); J.pop_back(); int at = -1; double most = 1; const double dx = L[b].x - L[a].x, dz = L[b].z - L[a].z, l = hyp2(dx, dz);
    for (int k = a + 1; k < b; k++) { const double ex = L[k].x - L[a].x, ez = L[k].z - L[a].z, t = l > 0 ? clampd((ex * dx + ez * dz) / (l * l), 0, 1) : 0, off = hyp2(ex - dx * t, ez - dz * t) * 100 / FLAT_CM, up = ab(L[k].y - L[a].y - (L[b].y - L[a].y) * t) * 100 / LEVEL, d = hi(off, up); if (d > most) { most = d; at = k; } } if (at < 0 && b - a > 1 && l > 300) at = (a + b) / 2; if (at >= 0) { keep[at] = 1; J.push_back({a, at}); J.push_back({at, b}); } } /* (300 m: a step of the stored line can't be over 327) */
  vector<C3> o; for (int k = 0; k < n; k++) if (keep[k]) { const C3 c = {cm(L[k].x), cm(L[k].z), cm(L[k].y)}; if (o.empty() || o.back().x != c.x || o.back().z != c.z) o.push_back(c); } if (o.size() < 2) o.push_back({o[0].x + 1, o[0].z, o[0].y}); return o;
}
/* cut where it crosses the squares' borders (a point of its own right on one is such a place too) */
struct Bit { Line_ L; Sq q; }; static double lengthOf(const Line_& L) { return L.back().s - L.front().s; }
static vector<Bit> cut(const Line_& L) {
  vector<Line_> o(1); o[0].push_back(L[0]); for (size_t i = 0; i + 1 < L.size(); i++) { const P &a = L[i], &b = L[i + 1]; vector<double> T; for (int e = 0; e < 2; e++) { const double u = e ? a.z : a.x, v = e ? b.z : b.x; for (double k = fl(lo(u, v) / SIDE_M) + 1; k * SIDE_M <= hi(u, v); k++) T.push_back((k * SIDE_M - u) / (v - u)); }
    std::sort(T.begin(), T.end()); for (double t : T) { P p = {a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t, a.s + (b.s - a.s) * t, a.on}; if (p.s - o.back().back().s > 1e-6) { o.back().push_back(p); } if (o.back().size() > 1) o.push_back({o.back().back()}); } if (b.s - o.back().back().s > 1e-9) o.back().push_back(b); }
  if (o.back().size() < 2 && o.size() > 1) o.pop_back();
  while (o.size() > 1) { size_t k = 0; for (size_t i = 1; i < o.size(); i++) if (lengthOf(o[i]) < lengthOf(o[k])) k = i; if (lengthOf(o[k]) >= SHORT_M) break; const size_t to = !k ? 1 : k + 1 == o.size() ? k - 1 : lengthOf(o[k - 1]) > lengthOf(o[k + 1]) ? k - 1 : k + 1, a = lo(k, to), b = a + 1; o[a].insert(o[a].end(), o[b].begin() + 1, o[b].end()); o.erase(o.begin() + b); }
  vector<Bit> B; for (Line_& l : o) { const P m = along(l, (l.front().s + l.back().s) / 2); B.push_back({l, sqOf(m.x, m.z)}); } return B;
}
/* do two lines come within d of each other? (kern/traffic.h nearLines, which the old cars went by) */
static bool nearby(const vector<C3>& a, const vector<C3>& b, double d) {
  const double d2 = d * d * 1e4; auto ps = [](const C3& p, const C3& s, const C3& e) { const double ex = e.x - s.x, ez = e.z - s.z, l = ex * ex + ez * ez, t = l != 0 ? clampd(((p.x - s.x) * ex + (p.z - s.z) * ez) / l, 0, 1) : 0, dx = s.x + ex * t - p.x, dz = s.z + ez * t - p.z; return dx * dx + dz * dz; };
  for (size_t i = 0; i + 1 < a.size(); i++) for (size_t j = 0; j + 1 < b.size(); j++) { const C3 &p = a[i], &q = a[i + 1], &r = b[j], &s = b[j + 1]; const double den = (double)(q.x - p.x) * (s.z - r.z) - (double)(q.z - p.z) * (s.x - r.x);
    if (den != 0) { const double t = ((double)(r.x - p.x) * (s.z - r.z) - (double)(r.z - p.z) * (s.x - r.x)) / den, u = ((double)(r.x - p.x) * (q.z - p.z) - (double)(r.z - p.z) * (q.x - p.x)) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true; } if (ps(p, r, s) < d2 || ps(q, r, s) < d2 || ps(r, p, q) < d2 || ps(s, p, q) < d2) return true; } return false;
}

/* ---- the old lanes */
struct In_ { vector<double> meta, start, x, y, z, on, width, oneway, kind, name, road, a, b, fwd, piece, from, to, deg, group, key, at, corner, rings, cuts; }; static In_ I; static vector<string> NAMES;
static void readIn(const string& f) {
  const string d = slurp(f); const double *p = (const double*)d.data(), *e = p + d.size() / 8; for (vector<double>* v : {&I.meta, &I.start, &I.x, &I.y, &I.z, &I.on, &I.width, &I.oneway, &I.kind, &I.name, &I.road, &I.a, &I.b, &I.fwd, &I.piece, &I.from, &I.to, &I.deg, &I.group, &I.key, &I.at, &I.corner, &I.rings, &I.cuts}) { if (p >= e || p + 1 + (size_t)*p > e) die(f + ": cut short"); v->assign(p + 1, p + 1 + (size_t)*p); p += 1 + (size_t)*p; } if (p != e) die(f + ": not as lanes_cut.mjs writes it");
  const string n = slurp(f + ".names"); for (size_t k = 0, q; (q = n.find('\n', k)) != string::npos; k = q + 1) NAMES.push_back(n.substr(k, q - k)); if (NAMES.empty() || !NAMES[0].empty()) die(f + ".names: its first line is not empty");
}
enum { HIGHWAY, MAIN, STREET }; static const double SPEED[4] = {27, 20, 11, 14}; static const int CLASS[4] = {0, 2, 6, 2}; /* (kern/lanes.h laneOf; ways.h l_class) */
struct Lane_ { int road, piece, from, to, rev, arm0, arm1, group; double w, off, speed, s0, s1; int kind; Line_ L; bool dead, inner; vector<Bit> B; vector<int> id; double ex, ez, sx, sz; Sq cq = {}; int cityTo = -1, cityFrom = -1; double cy = 0; }; /* (cityTo, cityFrom: the city's lane it runs into or comes from, by its number in square cq; cy: the height it has there) (arm0, arm1: which of its junctions' arms it leaves by and arrives on; ex, ez: the way it goes at its end; sx, sz: at its start; id: each piece's number in its square) */
static vector<Lane_> L_; static vector<vector<int>> OUT_, IN_;
static const P* roadPt(int road, int i) { static P p; const int k = (int)I.start[road] + i; p = {I.x[k], I.z[k], I.y[k], 0, (u8)I.on[k]}; return &p; }
static void lanes() {
  const int n = (int)I.meta[0]; L_.resize(n); OUT_.resize((size_t)I.meta[2]); IN_.resize((size_t)I.meta[2]);
  for (int i = 0; i < n; i++) {
    Lane_& l = L_[i]; l.road = (int)I.road[i]; l.piece = (int)I.piece[i]; l.from = (int)I.from[i]; l.to = (int)I.to[i]; l.kind = (int)I.kind[l.road]; l.speed = SPEED[l.kind]; l.w = I.width[l.road]; l.off = I.oneway[l.road] ? 0 : l.w * .25; l.group = (int)I.group[i]; l.dead = l.inner = false; l.arm0 = l.arm1 = -1; l.rev = i + 1 < n && I.piece[i + 1] == I.piece[i] ? i + 1 : i && I.piece[i - 1] == I.piece[i] ? i - 1 : -1; OUT_[l.from].push_back(i); IN_[l.to].push_back(i);
    const int a = (int)I.a[i], b = (int)I.b[i], m = b - a + 1; const bool f = I.fwd[i]; vector<P> C; for (int k = 0; k < m; k++) { const P p = *roadPt(l.road, f ? a + k : b - k); if (C.empty() || hyp2(p.x - C.back().x, p.z - C.back().z) > .02) C.push_back(p); } if (C.size() < 2) die("a lane that is a point");
    for (int k = 0; k < (int)C.size(); k++) { const P &p = C[k], &u = C[k ? k - 1 : 0], &v = C[k + 1 < (int)C.size() ? k + 1 : k]; double dx = v.x - u.x, dz = v.z - u.z; const double d = hi(1e-9, hyp2(dx, dz)); dx /= d; dz /= d; l.L.push_back({p.x - dz * l.off, p.z + dx * l.off, p.y, 0, p.on}); if (!k) { l.sx = dx; l.sz = dz; } l.ex = dx; l.ez = dz; }
  }
}
static double nodeX(int lane) { return L_[lane].L.back().x + L_[lane].ez * L_[lane].off; } static double nodeZ(int lane) { return L_[lane].L.back().z - L_[lane].ex * L_[lane].off; } /* (its end, on its road's own line) */
static bool joint(int node) { return I.deg[node] >= 3; }
static vector<int> after(int i) { vector<int> o; for (int k : OUT_[L_[i].to]) if (k != L_[i].rev) o.push_back(k); return o; }
/* where a lane runs into the next one, both end in one point: the corner of their two lines */
static void corners() {
  for (size_t i = 0; i < L_.size(); i++) if (!joint(L_[i].to)) for (int k : after((int)i)) {
    Lane_ &a = L_[i], &b = L_[k]; const double c = a.ex * b.sx + a.ez * b.sz, off = (a.off + b.off) / 2, m = off / hi(.6, 1 + c), X = nodeX((int)i), Z = nodeZ((int)i), x = X - (a.ez + b.sz) * m, z = Z + (a.ex + b.sx) * m, by = off * sq(hi(0, (1 - c) / hi(.05, 1 + c))); const bool in = a.ex * b.sz - a.ez * b.sx > 0; /* (a bend to the right: this side is the inside of it) */
    const auto end = [&](Line_& L, bool last) { P e = last ? L.back() : L.front(); e.x = x; e.z = z; while (L.size() > 2) { const P& q = last ? L[L.size() - 2] : L[1]; if (hyp2(q.x - X, q.z - Z) > (in ? by : 0) + .3 + off) break; if (last) L.erase(L.end() - 2); else L.erase(L.begin() + 1); } if (last) L.back() = e; else L.front() = e; }; end(a.L, true); end(b.L, false); }
}
/* the junctions that are one: each one's first (itself); inner: the lanes between them */
static vector<int> ONE; static int one(int n) { while (ONE[n] != n) n = ONE[n]; return n; } static int nInner = 0;
/* (which crossroads with lights a node is, or -1) */
static int lights(int node) { static std::map<int, int> M; if (M.empty()) for (size_t k = 0; k < I.key.size(); k++) M[(int)I.key[k]] = (int)k; const auto it = M.find(node); return it == M.end() ? -1 : it->second; } static bool lit(int node) { return lights(node) >= 0; }
static void merge() {
  ONE.resize(OUT_.size()); for (size_t k = 0; k < ONE.size(); k++) ONE[k] = (int)k; for (Lane_& l : L_) if (joint(l.from) && joint(l.to) && l.from != l.to && l.s1 - l.s0 < HOLDS && !lit(l.from) && !lit(l.to)) { l.inner = true; nInner++; const int a = one(l.from), b = one(l.to); ONE[hi(a, b)] = lo(a, b); }
}
/* the ways from lane i through its junction: the lanes between, then the one it comes out on; the shortest to each */
struct Way_ { vector<int> by; int to; double len; };
static void through(int i, vector<int>& by, double len, vector<Way_>& o) {
  for (int k : after(by.empty() ? i : by.back())) { const Lane_& l = L_[k]; if (!l.inner) { if (k == L_[i].rev) continue; Way_* had = 0; for (Way_& w : o) if (w.to == k) had = &w; if (!had) o.push_back({by, k, len}); else if (len < had->len) *had = {by, k, len}; continue; }
    bool been = l.to == L_[i].to; for (int q : by) been |= L_[q].to == l.to; if (been) continue; by.push_back(k); through(i, by, len + l.L.back().s, o); by.pop_back(); }
}
static void trim() {
  for (Lane_& l : L_) { measure(l.L); const double T = l.L.back().s; if (!(T > .1)) die("a lane of no length"); l.s0 = joint(l.from) ? lo(OUT_M, .4 * T) : 0; l.s1 = joint(l.to) ? T - lo(STOP, .4 * T) : T; }
  merge(); for (Lane_& l : L_) if (joint(l.from) && joint(l.to) && !l.inner) l.speed = lo(l.speed, sq(2 * SLOWS * hi(1, l.s1 - l.s0 - ROOM)));
  for (bool more = true; more;) { more = false; for (size_t i = 0; i < L_.size(); i++) { if (L_[i].dead) continue; const vector<int> A = after((int)i); bool d = !(A.empty() && (L_[i].rev >= 0 || L_[i].cityTo >= 0)); for (int k : A) d = d && L_[k].dead; if (d) L_[i].dead = more = true; } }
}

/* ---- the squares */
struct Lists {
#define V_(name, T, g) vector<T> name;
  WAYS_IN(V_)
#undef V_
  struct Wide { vector<C3> l, t, w; vector<C3> j, p, s; } c; size_t had = 0; /* (lanes that were in the city's own file) */ vector<pair<int, C3>> more; /* (city's lanes that now lead somewhere: which, {square, lane}) */ vector<int> names{0}; int name(int k) { for (size_t i = 0; i < names.size(); i++) if (names[i] == k) return (int)i; names.push_back(k); return (int)names.size() - 1; } }; /* (c: points in cm of the world) */
static std::map<Sq, Lists> S_;
/* the city's own files of ways, near the land round it; a square's lists begin with what is in its file */
static std::map<Sq, string> CITY;
static vector<C3> places(const i16* x, const i16* z, const i16* y, int n, const u16* each, i32 X, i32 Z, i32 Y) { vector<C3> o; int left = 0, at = 0; C3 p = {}; for (int k = 0; k < n; k++) { if (!left) { p = {X, Z, Y}; left = each ? each[at++] : 1; } p = {p.x + x[k], p.z + z[k], p.y + y[k]}; o.push_back(p); left--; } return o; }
static Raw rawOf(Sq q) { const string& b = CITY[q]; Raw R = {}; const char* at = ""; if (const int e = unpack((const u8*)b.data(), (u32)b.size(), R, at)) die("the city's ways of square " + at_(q) + " do not open (" + std::to_string(e) + ", " + at + ")"); return R; }
/* (the city's own lanes lead on into squares it does not have, where a tunnel goes under open water: squares of the land round it now, whose lanes have nothing to do with those numbers. Such a lane ends at its border, and one that begins there starts from nothing) */
static std::set<Sq> LAND; static bool gone(Sq q) { return !CITY.count(q) && LAND.count(q); }
static Sq by9(Sq q, int n) { return {q.first + n % 3 - 1, q.second + n / 3 - 1}; }
static bool startsAt(Sq q, const C3& p) { const Sq a = sqOf((p.x - 1) / 100., (p.z - 1) / 100.), b = sqOf((p.x + 1) / 100., (p.z + 1) / 100.); for (const Sq& k : {a, b, Sq{a.first, b.second}, Sq{b.first, a.second}}) if (k != q && gone(k)) return true; return false; }
static Lists& listsOf(Sq q) {
  const auto f = S_.find(q); if (f != S_.end()) return f->second; Lists& s = S_[q]; if (!CITY.count(q)) return s; const Raw R = rawOf(q);
#define TAKE_(name, T, g) s.name.assign(R.name, R.name + R.n[g]);
  WAYS_IN(TAKE_)
#undef TAKE_
  const i32 X = q.first * 40000 + 20000, Z = q.second * 40000 + 20000, Y = R.base; s.c.l = places(R.l_x, R.l_z, R.l_y, (int)s.l_x.size(), R.l_n, X, Z, Y); s.c.t = places(R.t_x, R.t_z, R.t_y, (int)s.t_x.size(), R.t_n, X, Z, Y); s.c.w = places(R.w_x, R.w_z, R.w_y, (int)s.w_x.size(), R.w_n, X, Z, Y); s.c.j = places(R.j_x, R.j_z, R.j_y, (int)s.j_x.size(), 0, X, Z, Y); s.c.p = places(R.p_x, R.p_z, R.p_y, (int)s.p_x.size(), 0, X, Z, Y); s.c.s = places(R.s_x, R.s_z, R.s_y, (int)s.s_x.size(), 0, X, Z, Y);
  s.names.clear(); const char* t = (const char*)R.text; for (int k = 0; k < R.names; k++) { const string w = t; t += w.size() + 1; int at = (int)(std::find(NAMES.begin(), NAMES.end(), w) - NAMES.begin()); if (at == (int)NAMES.size()) NAMES.push_back(w); s.names.push_back(at); } s.had = s.l_n.size();
  vector<u8> S; vector<u16> N; for (size_t k = 0, at = 0, p = 0; k < s.had; p += s.l_n[k++]) { int left = 0; const int n = s.l_nnext[k]; for (int e = 0; e < n; e++, at++) if (!gone(by9(q, s.n_sq[at]))) { S.push_back(s.n_sq[at]); N.push_back(s.n_lane[at]); left++; } if (n && !left) s.l_flags[k] = (u16)((s.l_flags[k] & ~(7 << 8)) | ways::MAP_END << 8); s.l_nnext[k] = (u8)left; if (s.l_from[k] < 0 && !(s.l_flags[k] >> 5 & 7) && startsAt(q, s.c.l[p])) s.l_flags[k] |= ways::MAP_END << 5; }
  s.n_sq = S; s.n_lane = N; return s;
}
static int slotNew() { OUT_.push_back({}); IN_.push_back({}); I.deg.push_back(2); return (int)OUT_.size() - 1; }
static int nCuts = 0, nTo = 0, nFrom = 0, nAlone = 0; static vector<string> alone;
/* where the city goes on: its lanes that begin (to) or end there with nothing beyond, on that road, that way, on that level */
struct Mouth { Sq q; int lane; P p; double dx, dz, s, side; int name; float speed, w; };
static vector<Mouth> mouths(const P& e, double dx, double dz, double off, double wide, bool to) {
  vector<Mouth> o; const Sq me = sqOf(e.x, e.z); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const Sq q = {me.first + i, me.second + j}; if (!CITY.count(q)) continue; areset(); const Raw R = rawOf(q); const vector<C3> L = places(R.l_x, R.l_z, R.l_y, R.n[ways::G_LP], R.l_n, q.first * 40000 + 20000, q.second * 40000 + 20000, R.base);
    for (int k = 0, at = 0, nx = 0; k < R.n[ways::G_L]; at += R.l_n[k], nx += R.l_nnext[k++]) { const int m = R.l_n[k], why = to ? R.l_flags[k] >> 5 & 7 : R.l_flags[k] >> 8 & 7; bool none = why == ways::MAP_END; if (to) none = none || (!why && startsAt(q, L[at])); else if (R.l_nnext[k]) { none = true; for (int e = 0; e < R.l_nnext[k]; e++) none = none && gone(by9(q, R.n_sq[nx + e])); } if (!none || (to ? R.l_from[k] : R.l_to[k]) >= 0) continue; const C3 &p = L[at + (to ? 0 : m - 1)], &n = L[at + (to ? 1 : m - 2)]; double ux = (to ? n.x - p.x : p.x - n.x) / 100., uz = (to ? n.z - p.z : p.z - n.z) / 100.; const double l = hi(1e-6, hyp2(ux, uz)); ux /= l; uz /= l;
      const double rx = p.x / 100. - e.x, rz = p.z / 100. - e.z, s = rx * dx + rz * dz, side = rz * dx - rx * dz + off; if (ux * dx + uz * dz < .8 || ab(s) > JOIN || ab(side) > wide / 2 + 8 || ab(p.y / 100. - e.y) > (e.on & 2 ? 15 : 5)) continue; /* (tubes in a river: the two sets of data have them metres apart, and nobody sees it) */ o.push_back({q, k, {p.x / 100., p.z / 100., p.y / 100., 0, e.on}, ux, uz, s, side, 0, R.l_speed[k] * .2f, R.l_width[k] / 25.f}); } } return o;
}
static void joinCity() {
  if (CITY.empty()) return; for (const auto& [q, b] : CITY) { areset(); const Raw R = rawOf(q); bool any = false; for (int k = 0; k < R.n[ways::G_N]; k++) any = any || gone(by9(q, R.n_sq[k])); if (any) listsOf(q); }
  struct Try { double cost; int cut; Mouth m; }; struct End { int lane; bool to; }; vector<End> E; vector<Try> T; for (double c : I.cuts) { const int n = (int)c; nCuts++; for (int i : IN_[n]) E.push_back({i, true}); for (int i : OUT_[n]) E.push_back({i, false}); }
  for (size_t k = 0; k < E.size(); k++) { const Lane_& l = L_[E[k].lane]; const P e = E[k].to ? l.L.back() : l.L.front(); for (const Mouth& m : mouths(e, E[k].to ? l.ex : l.sx, E[k].to ? l.ez : l.sz, l.off, l.w, E[k].to)) T.push_back({ab(m.side - l.off) + 2 * ab(m.p.y - e.y) + .02 * ab(m.s), (int)k, m}); }
  std::sort(T.begin(), T.end(), [](const Try& a, const Try& b) { return a.cost < b.cost; }); std::map<std::tuple<int, int, int, bool>, int> taken; vector<vector<Mouth>> has(E.size()); for (const Try& t : T) if (taken.emplace(std::tuple{t.m.q.first, t.m.q.second, t.m.lane, E[t.cut].to}, t.cut).second) has[t.cut].push_back(t.m); /* (each of the city's to the nearest of these) */
  for (size_t k = 0; k < E.size(); k++) { const int i = E[k].lane; const bool to = E[k].to; if (has[k].empty()) { nAlone++; const P& e = to ? L_[i].L.back() : L_[i].L.front(); char t[80]; snprintf(t, 80, "%s %.0f,%.0f,%.0f", to ? "to" : "from", e.x, e.z, e.y); alone.push_back(t); continue; }
    measure(L_[i].L); const double len = L_[i].L.back().s; double near = 1e9, far = -1e9; for (const Mouth& m : has[k]) { near = lo(near, to ? m.s : -m.s); far = hi(far, to ? m.s : -m.s); } const double back = clampd(JOIN - near, 1, hi(1, len * .7)); (void)far; L_[i].L = to ? stretch(L_[i].L, 0, len - back) : stretch(L_[i].L, back, len); Line_& G = L_[i].L; measure(G);
    const P a = to ? G.back() : G.front(), b = to ? G[G.size() - 2] : G[1]; const double l = hi(1e-6, hyp2(a.x - b.x, a.z - b.z)), ux = (to ? a.x - b.x : b.x - a.x) / l, uz = (to ? a.z - b.z : b.z - a.z) / l; const int node = slotNew(), old = to ? L_[i].to : L_[i].from; if (to) { L_[i].to = node; IN_[node].push_back(i); auto& v = IN_[old]; v.erase(std::find(v.begin(), v.end(), i)); L_[i].ex = ux; L_[i].ez = uz; } else { L_[i].from = node; OUT_[node].push_back(i); auto& v = OUT_[old]; v.erase(std::find(v.begin(), v.end(), i)); L_[i].sx = ux; L_[i].sz = uz; }
    if (L_[i].rev >= 0) { L_[L_[i].rev].rev = -1; L_[i].rev = -1; }
    for (const Mouth& m : has[k]) { Lane_ c = L_[i]; c.piece = -1 - (int)L_.size(); c.L.clear(); c.group = -1; c.speed = lo(L_[i].speed, (double)m.speed); if (!(c.speed > 1)) c.speed = L_[i].speed; c.cq = m.q; const P p = to ? a : m.p, q = to ? m.p : a; const double px = to ? ux : m.dx, pz = to ? uz : m.dz, qx = to ? m.dx : ux, qz = to ? m.dz : uz, D = hyp2(q.x - p.x, q.z - p.z), h = D / 3; if (D < 1) continue; const int n = (int)hi(3, std::ceil(D / 2));
      for (int e = 0; e <= n; e++) { const double t = (double)e / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, F = t * t * t; c.L.push_back({A * p.x + B * (p.x + px * h) + C * (q.x - qx * h) + F * q.x, A * p.z + B * (p.z + pz * h) + C * (q.z - qz * h) + F * q.z, p.y + (q.y - p.y) * t, 0, a.on}); }
      c.sx = px; c.sz = pz; c.ex = qx; c.ez = qz; c.cityTo = to ? m.lane : -1; c.cityFrom = to ? -1 : m.lane; c.cy = m.p.y; const int id = (int)L_.size(), end = slotNew(); c.from = to ? node : end; c.to = to ? end : node; OUT_[c.from].push_back(id); IN_[c.to].push_back(id); L_.push_back(c); (to ? nTo : nFrom)++; } }
}
static int from9(Sq me, Sq to) { const int i = to.first - me.first, j = to.second - me.second; if (ab(i) > 1 || ab(j) > 1) die("square " + at_(me) + " leads into " + at_(to) + ", which is not beside it"); return (j + 1) * 3 + i + 1; }
struct Arm_ { int piece; bool atB; double ux, uz; int in, out, group, name, cls, road, cross; double w; };
struct Node_ { int id; double x, z, y; Sq q; int num, signal; vector<Arm_> A; vector<int> all, in, out; vector<P> at; }; static vector<Node_> N_; static vector<int> nodeOf;
static void nodes() {
  nodeOf.assign(OUT_.size(), -1); vector<vector<int>> same(OUT_.size()); for (size_t m = 0; m < OUT_.size(); m++) if (joint((int)m)) same[one((int)m)].push_back((int)m); for (size_t s = 0; s < OUT_.size(); s++) { if (!joint((int)s) || one((int)s) != (int)s) continue; Node_ n = {(int)s, 0, 0, 0, {}, 0, -1, {}, {}, {}, {}, {}};
    for (const int m : same[s]) { P p = {}; if (IN_[m].empty()) { const Lane_& l = L_[OUT_[m][0]]; p.x = l.L[0].x + l.sz * l.off; p.z = l.L[0].z - l.sx * l.off; p.y = l.L[0].y; } else { p.x = nodeX(IN_[m][0]); p.z = nodeZ(IN_[m][0]); p.y = L_[IN_[m][0]].L.back().y; } n.all.push_back((int)m); n.at.push_back(p); n.x += p.x; n.z += p.z; n.y += p.y; for (int i : IN_[m]) if (!L_[i].inner) n.in.push_back(i); for (int i : OUT_[m]) if (!L_[i].inner) n.out.push_back(i); }
    const double many = (double)n.all.size(); n.x /= many; n.z /= many; n.y /= many; n.y = height(n.x, n.z, n.y); n.q = sqOf(n.x, n.z);
    const auto arm = [&](int i, bool in) { Lane_& l = L_[i]; const bool atB = in == (bool)I.fwd[i]; const P me = n.at[std::find(n.all.begin(), n.all.end(), in ? l.to : l.from) - n.all.begin()]; int k = 0; while (k < (int)n.A.size() && !(n.A[k].piece == l.piece && n.A[k].atB == atB)) k++; if (k == (int)n.A.size()) { const P p = along(l.L, in ? hi(0, l.L.back().s - 6) : lo(6, l.L.back().s)); const double dx = p.x - (in ? -l.ez : -l.sz) * l.off - me.x, dz = p.z - (in ? l.ex : l.sx) * l.off - me.z, d = hi(1e-6, hyp2(dx, dz)); n.A.push_back({l.piece, atB, dx / d, dz / d, 0, 0, 255, (int)I.name[l.road], CLASS[l.kind], l.road, -1, l.w}); } return k; };
    for (int i : n.in) arm(i, true); for (int i : n.out) arm(i, false); std::sort(n.A.begin(), n.A.end(), [](const Arm_& a, const Arm_& b) { return jatan2(a.ux, -a.uz) < jatan2(b.ux, -b.uz); }); for (int i : n.in) { const int k = arm(i, true); L_[i].arm1 = k; n.A[k].in++; if (L_[i].group >= 0) n.A[k].group = L_[i].group; } for (int i : n.out) { const int k = arm(i, false); L_[i].arm0 = k; n.A[k].out++; }
    n.signal = lights((int)s); for (int m : n.all) nodeOf[m] = (int)N_.size(); N_.push_back(n); }
}
/* its lanes, cut, and numbered in their squares */
static void number() {
  for (Lane_& l : L_) if (!l.inner) l.B = cut(ground(stretch(l.L, l.s0, l.s1)));
  /* (lane into lane, no junction between: one height where they meet, the one that goes on's) */
  for (Lane_& l : L_) if (!l.inner && !joint(l.to)) for (int k : after((int)(&l - &L_[0]))) l.B.back().L.back().y = L_[k].B.front().L.front().y;
  /* (a street's end and the way back from it are in one square) */
  for (Lane_& l : L_) if (after((int)(&l - &L_[0])).empty() && l.rev >= 0 && !joint(l.to)) { Bit &a = l.B.back(), &b = L_[l.rev].B.front(); if (a.q != b.q) { Bit& s = lengthOf(a.L) < lengthOf(b.L) ? a : b; s.q = &s == &a ? b.q : a.q; } }
  for (Lane_& l : L_) for (Bit& b : l.B) { Lists& s = listsOf(b.q); l.id.push_back((int)s.l_n.size()); s.l_n.push_back(0); }
  for (Node_& n : N_) { Lists& s = listsOf(n.q); n.num = (int)s.j_kind.size(); s.j_kind.push_back(n.signal >= 0 ? ways::J_SIGNALS : ways::J_FREE); }
  for (auto& [q, s] : S_) s.l_n.resize(s.had);
}
static void put(vector<C3>& to, vector<u16>& n, const vector<C3>& P) { to.insert(to.end(), P.begin(), P.end()); n.push_back((u16)P.size()); }
static u8 u8of(double v) { return (u8)clampd(std::lround(v), 0, 255); }
static vector<vector<vector<C3>>> PIECE; /* (each lane's pieces' points) */
static void writeLanes() {
  PIECE.resize(L_.size()); std::map<Sq, vector<pair<int, int>>> O; for (size_t i = 0; i < L_.size(); i++) for (size_t k = 0; k < L_[i].B.size(); k++) { PIECE[i].push_back(thin(L_[i].B[k].L)); O[L_[i].B[k].q].push_back({(int)i, (int)k}); }
  for (size_t i = 0; i < L_.size(); i++) { if (L_[i].cityTo >= 0) PIECE[i].back().back().y = cm(L_[i].cy); if (L_[i].cityFrom >= 0) PIECE[i].front().front().y = cm(L_[i].cy); } /* (the very point) */
  for (auto& [q, V] : O) { Lists& s = listsOf(q); for (auto [i, k] : V) {
    const Lane_& l = L_[i]; const Bit& b = l.B[k]; const int last = (int)l.B.size() - 1; if (l.id[k] != (int)s.l_n.size()) die("lanes out of their order"); put(s.c.l, s.l_n, PIECE[i][k]); s.l_width.push_back(u8of(l.off ? l.w * 25 : lo(l.w * 50, 255))); s.l_speed.push_back(u8of(l.speed * 5)); s.l_class.push_back((u8)CLASS[l.kind]); s.l_name.push_back((u16)s.name((int)I.name[l.road])); s.l_merge_dm.push_back(0); s.l_split_dm.push_back(0);
    int on = 0; for (const P& p : b.L) on |= p.on; int fl_ = (on & 1 ? ways::F_BRIDGE : 0) | (on & 2 ? ways::F_TUNNEL : 0) | (l.off ? 0 : ways::F_ONEWAY) | (l.dead ? ways::F_DEAD : 0) | (!on && lengthOf(b.L) >= 60 ? ways::F_OPEN : 0); int tw = -1; if (l.rev >= 0) { const Lane_& r = L_[l.rev]; double best = 1e9; const double T = l.L.back().s, me = (b.L.front().s + b.L.back().s) / 2; for (size_t e = 0; e < r.B.size(); e++) if (r.B[e].q == q) { const double d = ab(T - (r.B[e].L.front().s + r.B[e].L.back().s) / 2 - me); if (d < best) { best = d; tw = r.id[e]; } } if (k == last && !joint(l.to) && after(i).empty()) tw = r.B[0].q == q ? r.id[0] : -1; }
    int to = -1, toSq = 4, toLeg = 255, fr = -1, frSq = 4, frLeg = 255, ctl = 0, group = 255, nn = 0; if (k < last) { s.n_sq.push_back((u8)from9(q, l.B[k + 1].q)); s.n_lane.push_back((u16)l.id[k + 1]); nn = 1; } else if (joint(l.to)) { const Node_& n = N_[nodeOf[l.to]]; to = n.num; toSq = from9(q, n.q); toLeg = l.arm1; if (n.signal >= 0) { ctl = ways::C_SIGNAL; group = l.group; } } else if (l.cityTo >= 0) { s.n_sq.push_back((u8)from9(q, l.cq)); s.n_lane.push_back((u16)l.cityTo); nn = 1; listsOf(l.cq).more.push_back({l.cityTo, {0, 0, 0}}); } else { for (int x : after(i)) { s.n_sq.push_back((u8)from9(q, L_[x].B[0].q)); s.n_lane.push_back((u16)L_[x].id[0]); nn++; } if (!nn) fl_ |= (l.rev >= 0 ? ways::STREET_END : ways::SIGNS_END) << 8; }
    if (!k && joint(l.from)) { const Node_& n = N_[nodeOf[l.from]]; fr = n.num; frSq = from9(q, n.q); frLeg = l.arm0; } else if (!k && l.cityFrom >= 0) listsOf(l.cq).more.push_back({l.cityFrom, {(q.second - l.cq.second + 1) * 3 + q.first - l.cq.first + 1, l.id[0], 1}}); else if (!k) { bool any = false; for (int x : IN_[l.from]) any |= x != l.rev; if (!any) fl_ |= (l.rev >= 0 ? ways::STREET_END : ways::SIGNS_END) << 5; }
    s.l_flags.push_back((u16)fl_); s.l_twin.push_back((i16)tw); s.l_ctl.push_back((u8)ctl); s.l_group.push_back((u8)group); s.l_to.push_back((i16)to); s.l_to_sq.push_back((u8)toSq); s.l_to_leg.push_back((u8)toLeg); s.l_from.push_back((i16)fr); s.l_from_sq.push_back((u8)frSq); s.l_from_leg.push_back((u8)frLeg); s.l_nnext.push_back((u8)nn); } }
}
/* the city's lanes that go on now, or are come to: they no longer end or begin with nothing; where they lead goes in among the others' */
static void goOn() {
  for (auto& [q, s] : S_) for (const auto& [k, to] : s.more) { if (!to.y) { s.l_flags[k] &= (u16)~(7 << 5); continue; } int at = 0; for (int i = 0; i < k; i++) at += s.l_nnext[i]; s.n_sq.insert(s.n_sq.begin() + at, (u8)to.x); s.n_lane.insert(s.n_lane.begin() + at, (u16)to.z); s.l_nnext[k]++; s.l_flags[k] &= (u16)~(7 << 8 | ways::F_DEAD); }
}
/* ---- the junctions: their turns, arms, lights */
static int nTurn = 0, nMeet = 0; static vector<vector<C3>> TURNS; static vector<int> MOVED; 
static Line_ turn(const Lane_& a, const Lane_& b, double& bend) {
  const P e = a.L.back(), f = b.L.front(); const double Ta = a.L.back().s, c = clampd(a.ex * b.sx + a.ez * b.sz, -1, 1), sn = a.ex * b.sz - a.ez * b.sx; bend = jatan2(sn, c) * 180 / PI; /* (right: over 0) */ const double hasA = Ta - a.s1, hasB = b.s0; double sa = Ta - lo(5, hasA), sb = lo(5, hasB);
  if (ab(sn) > .34) { const double dx = f.x - e.x, dz = f.z - e.z, ua = (dx * b.sz - dz * b.sx) / sn, ub = (dx * a.ez - dz * a.ex) / sn, T = bend > 0 ? 5 : 6.5; if (ab(ua) < 8 && ab(ub) < 8) { sa = clampd(Ta + ua - T, a.s1, Ta); sb = clampd(ub + T, 0, b.s0); } } /* (round the corner of the two lines) */
  Line_ o = stretch(a.L, a.s1, sa); if (sa - a.s1 < .01) o.resize(1); const P p = along(a.L, sa), q = along(b.L, sb), p0 = along(a.L, hi(0, sa - .5)), p1 = along(a.L, sa + (sa < .5 ? .5 : 0)), q0 = along(b.L, sb), q1 = along(b.L, lo(b.L.back().s, sb + .5)); const double la = hi(1e-6, hyp2(p1.x - p0.x, p1.z - p0.z)), lb = hi(1e-6, hyp2(q1.x - q0.x, q1.z - q0.z)), D = hyp2(q.x - p.x, q.z - p.z), h = D * (.33 + .06 * lo(1.5, ab(bend) / 90)), ax = p.x + (p1.x - p0.x) / la * h, az = p.z + (p1.z - p0.z) / la * h, bx = q.x - (q1.x - q0.x) / lb * h, bz = q.z - (q1.z - q0.z) / lb * h; const int n = (int)hi(3, std::ceil(D / STEP_S));
  for (int k = 1; k < n; k++) { const double t = (double)k / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, E = t * t * t; o.push_back({A * p.x + B * ax + C * bx + E * q.x, A * p.z + B * az + C * bz + E * q.z, p.y + (q.y - p.y) * t, 0, (u8)(p.on | q.on)}); }
  Line_ r = stretch(b.L, sb, b.s0); if (b.s0 - sb < .01) r.erase(r.begin()); o.insert(o.end(), r.begin(), r.end()); Line_ u; for (const P& k : o) if (u.empty() || hyp2(k.x - u.back().x, k.z - u.back().z) > .02) u.push_back(k); else if (&k == &o.back()) u.back() = k; measure(u); return ground(u);
}
static void writeNodes() {
  for (const Node_& n : N_) {
    Lists& s = listsOf(n.q); const int t0 = (int)s.t_n.size(); if (n.num != (int)s.c.j.size()) die("junctions out of their order"); s.c.j.push_back({cm(n.x), cm(n.z), cm(n.y)}); s.j_x.push_back(0); s.j_groups.push_back(n.signal >= 0 ? 2 : 0); double off = n.signal >= 0 ? I.at[n.signal * 4 + 3] : 0; s.j_offset.push_back((u16)std::lround(off * 100)); s.j_turn0.push_back((u16)t0); s.j_nlegs.push_back((u16)n.A.size());
    for (const Arm_& a : n.A) { s.g_yaw.push_back((i16)std::lround(jatan2(a.ux, -a.uz) * 18000 / PI)); s.g_name.push_back((u16)s.name(a.name)); s.g_class.push_back((u8)a.cls); s.g_in.push_back((u8)a.in); s.g_out.push_back((u8)a.out); s.g_group.push_back((u8)a.group); s.g_ctl.push_back(n.signal >= 0 && a.in ? ways::C_SIGNAL : 0); s.g_cross.push_back(-1); }
    struct T_ { int a, b; vector<C3> p; }; vector<T_> T; for (int i : n.in) { vector<Way_> A; { vector<int> by; through(i, by, 0, A); } if (A.empty() && L_[i].rev >= 0) A.push_back({{}, L_[i].rev, 0}); for (const Way_& w : A) { const int k = w.to; const Lane_ &a = L_[i], &b = L_[k]; double bend = 0, v = 1e9; Line_ G; int at = i; for (size_t u = 0; u <= w.by.size(); u++) { const Lane_ &c = L_[at], &d = L_[u < w.by.size() ? w.by[u] : k]; double by; const Line_ t = turn(c, d, by); bend += by; G.insert(G.end(), t.begin() + (G.empty() ? 0 : 1), t.end()); if (u < w.by.size()) { const Line_ e = ground(stretch(d.L, d.s0, d.s1)); G.insert(G.end(), e.begin() + 1, e.end()); }
          const bool apart = hyp2(d.L.front().x - c.L.back().x, d.L.front().z - c.L.back().z) >= .6; /* (the old cars slowed for a turn only where the lanes do not meet) */ v = lo(v, lo(c.speed, d.speed) * (apart ? .6 : 1)); at = u < w.by.size() ? w.by[u] : k; }
        measure(G); vector<C3> p = thin(G); p.front() = PIECE[i].back().back(); p.back() = PIECE[k].front().front(); /* (the very same cm) */ put(s.c.t, s.t_n, p); s.t_joint.push_back((u16)n.num); s.t_from_sq.push_back((u8)from9(n.q, a.B.back().q)); s.t_from.push_back((u16)a.id.back()); s.t_to_sq.push_back((u8)from9(n.q, b.B[0].q)); s.t_to.push_back((u16)b.id[0]); s.t_kind.push_back(k == a.rev || ab(bend) > 150 ? 3 : ab(bend) < 35 ? 0 : bend > 0 ? 1 : 2); s.t_speed.push_back(u8of(v * 5)); T.push_back({i, k, p}); TURNS.push_back(p); nTurn++; } }
    s.j_nturns.push_back((u16)T.size()); for (size_t i = 0; i < T.size(); i++) { int m = 0; for (size_t k = 0; k < T.size(); k++) if (T[i].a != T[k].a && (T[i].b == T[k].b || nearby(T[i].p, T[k].p, CLEAR))) { s.m_turn.push_back((u16)(t0 + (int)k)); m++; } s.t_nmeet.push_back((u16)m); nMeet += m; }
    if (n.signal < 0) continue; double x = I.corner[n.signal * 2], z = I.corner[n.signal * 2 + 1]; if (x != x) { const Lane_& l = L_[n.in[0]]; const double y = jatan2(l.ex, l.ez) + .8; x = n.x - fsin(y) * 9; z = n.z - fcos(y) * 9; }
    { const double dx = x - n.x, dz = z - n.z, l = hyp2(dx, dz); double e = -1; bool was = false; int k; for (double u = 0; u < l + 12; u += .1) { height(n.x + dx / l * u, n.z + dz / l * u, n.y, &k); if (k == squares::ROAD || k == squares::KERB || k == squares::DECK) was = true; else if (was) { e = u; break; } } if (e > 0 && ab(e + 1.2 - l) > .5) { x = n.x + dx / l * (e + 1.2); z = n.z + dz / l * (e + 1.2); } } /* (movers.h Lights::place: 1.2 m past the kerb) */
    s.c.p.push_back({cm(x), cm(z), cm(height(x, z, n.y))}); s.p_joint.push_back((u16)n.num); int h = 0; for (int i : n.in) { const Lane_& l = L_[i]; s.h_yaw.push_back((i16)std::lround(jatan2(-l.ex, l.ez) * 18000 / PI)); s.h_group.push_back((u8)l.group); s.h_leg.push_back((u8)l.arm1); h++; } s.p_nheads.push_back((u8)h);
  }
}
/* ---- the walks */
static int nWalk[3] = {}; static double mWalk = 0;
static void walk(const Line_& L, int kind, Sq q, int joint_, int leg) { Lists& s = listsOf(q); put(s.c.w, s.w_n, thin(L)); s.w_width.push_back(u8of(kind == 2 ? 150 : PAVED * 50)); s.w_kind.push_back((u8)kind); s.w_joint.push_back((i16)joint_); s.w_leg.push_back((u8)leg); nWalk[kind]++; mWalk += lengthOf(L); }
/* what lies about a point: the numbers of all things up to `cell` m from it (and some further off), in their order */
struct About { double cell; std::map<pair<int, int>, vector<int>> M; void add(double x, double z, int k) { M[{(int)fl(x / cell), (int)fl(z / cell)}].push_back(k); }
  void at(double x, double z, vector<int>& o) const { const int a = (int)fl(x / cell), c = (int)fl(z / cell); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) if (const auto it = M.find({a + i, c + j}); it != M.end()) o.insert(o.end(), it->second.begin(), it->second.end()); }
  static void order(vector<int>& o) { std::sort(o.begin(), o.end()); o.erase(std::unique(o.begin(), o.end()), o.end()); } };
static void walks() {
  About RINGS{2, {}}, NODES{2, {}}; for (size_t k = 0; k + 2 < I.rings.size(); k += 3) RINGS.add(I.rings[k], I.rings[k + 1], (int)k); for (size_t j = 0; j < N_.size(); j++) for (const P& o : N_[j].at) NODES.add(o.x, o.z, (int)j);
  struct End { double x, z; int run; }; vector<End> E; struct Over { int road; double s; int node, arm; }; std::map<int, vector<Over>> O; int run = 0; const int R = (int)I.meta[1]; std::set<int> driven; for (const Lane_& l : L_) driven.insert(l.road);
  const auto kindAt = [](double x, double z, double y, double* h = 0) { squares::Face f; if (!squares::at(x, z, y, f)) return -1; if (h) *h = f.y; return f.kind; };
  for (int r : driven) { if (r >= R) die("a road that is not there"); Line_ C; for (int k = 0; k < (int)(I.start[r + 1] - I.start[r]); k++) { const P p = *roadPt(r, k); if (C.empty() || hyp2(p.x - C.back().x, p.z - C.back().z) > .02) C.push_back(p); } if (C.size() < 2) continue; measure(C); const double T = C.back().s, off = I.width[r] / 2 + KERB_M + PAVED / 2;
    const auto side = [&](double s, int e, double by) { const P p = along(C, s), a = along(C, hi(0, s - .5)), b = along(C, lo(T, s + .5)); const double dx = b.x - a.x, dz = b.z - a.z, l = hi(1e-6, hyp2(dx, dz)); return P{p.x - dz / l * by * e, p.z + dx / l * by * e, p.y, s, 0}; };
    vector<double> X; vector<int> R_; for (const P& p : C) RINGS.at(p.x, p.z, R_); About::order(R_); for (const int k : R_) { const double x = I.rings[k], z = I.rings[k + 1], rr = I.rings[k + 2]; for (const P& p : C) if (hyp2(p.x - x, p.z - z) < .6) { for (int e : {-1, 1}) { const double s = p.s + e * (rr + 2); if (s < 1 || s > T - 1) continue; const P a = side(s, -1, off), b = side(s, 1, off), m = along(C, s); const int km = kindAt(m.x, m.z, m.y); if (kindAt(a.x, a.z, a.y) != squares::WALK || kindAt(b.x, b.z, b.y) != squares::WALK || (km != squares::ROAD && km != squares::DECK)) continue; bool near = false; for (double u : X) near |= ab(u - s) < 3; if (near) continue; X.push_back(s);
          Line_ W{a, m, b}; measure(W); W = ground(W); int nd = -1, arm = -1; vector<int> NN; NODES.at(x, z, NN); About::order(NN); for (const int j : NN) for (const P& o : N_[j].at) if (hyp2(o.x - x, o.z - z) < 1) { nd = (int)j; const double dx = (m.x - x), dz = (m.z - z), l = hi(1e-6, hyp2(dx, dz)); double best = .7; for (size_t g = 0; g < N_[j].A.size(); g++) { const Arm_& A = N_[j].A[g]; const double c = A.road == r ? (A.ux * dx + A.uz * dz) / l : -1; if (c > best) { best = c; arm = (int)g; } } }
          const Sq q = nd >= 0 ? N_[nd].q : sqOf(m.x, m.z); if (nd >= 0 && arm < 0) nd = -1; Lists& L = listsOf(q); if (nd >= 0) { int g0 = 0; for (int j = 0; j < N_[nd].num; j++) g0 += L.j_nlegs[j]; if (L.g_cross[g0 + arm] < 0) L.g_cross[g0 + arm] = (i16)L.w_n.size(); } walk(W, 2, q, nd >= 0 ? N_[nd].num : -1, nd >= 0 ? arm : 255); } break; } }
    vector<double> S; for (double s = 0; s < T; s += STEP_S) S.push_back(s); S.push_back(T); S.insert(S.end(), X.begin(), X.end()); std::sort(S.begin(), S.end());
    for (int e : {-1, 1}) { Line_ W; const auto end = [&] { if (W.size() > 1) { Line_ M = W; measure(M); if (lengthOf(M) >= 3) { E.push_back({M.front().x, M.front().z, run}); E.push_back({M.back().x, M.back().z, run}); run++; for (const Bit& b : cut(M)) walk(b.L, 0, b.q, -1, 255); } } W.clear(); };
      for (double s : S) { P p = side(s, e, off); double h; if (kindAt(p.x, p.z, p.y, &h) != squares::WALK) { end(); continue; } p.y = h; if (!W.empty() && hyp2(p.x - W.back().x, p.z - W.back().z) < .02) continue; W.push_back(p); if (std::find(X.begin(), X.end(), s) != X.end()) { end(); W.push_back(p); } } end(); } }
  /* (round a corner: from a walk's end to the nearest other one it can see over nothing but pavement) */
  About ENDS{16, {}}; const auto ends = [&] { ENDS.M.clear(); for (size_t k = 0; k < E.size(); k++) ENDS.add(E[k].x, E[k].z, (int)k); }; const auto about = [&](const End& e) { vector<int> o; ENDS.at(e.x, e.z, o); About::order(o); return o; }; ends();
  { vector<End> L; for (const End& e : E) { int same = 0; for (const int k : about(e)) if (const End& o = E[k]; true) same += hyp2(o.x - e.x, o.z - e.z) < .05; if (same == 1) L.push_back(e); } E = L; ends(); } /* (where a crossing goes over, two walks meet already) */
  std::set<pair<int, int>> had; for (size_t i = 0; i < E.size(); i++) { int best = -1; double bd = 16; for (const int k : about(E[i])) { const double d = hyp2(E[k].x - E[i].x, E[k].z - E[i].z); if (E[k].run == E[i].run || d >= bd || d < .05) continue; bool ok = true; const double y = squares::top(E[i].x, E[i].z); for (double t = 0; t <= 1 && ok; t += .25 / hi(.25, d)) { const int q = kindAt(E[i].x + (E[k].x - E[i].x) * t, E[i].z + (E[k].z - E[i].z) * t, y); ok = q == squares::WALK || q == squares::KERB; } if (ok) { best = (int)k; bd = d; } } if (best < 0 || !had.insert({lo((int)i, best), hi((int)i, best)}).second) continue; const double y = squares::top(E[i].x, E[i].z); Line_ W{{E[i].x, E[i].z, y, 0, 0}, {E[best].x, E[best].z, y, 0, 0}}; measure(W); W = ground(W); walk(W, 1, sqOf((E[i].x + E[best].x) / 2, (E[i].z + E[best].z) / 2), -1, 255); }
}

/* ---- the files */
static void steps(Sq q, i32 base, const vector<C3>& P, const vector<u16>* n, vector<i16>& x, vector<i16>& z, vector<i16>& y) {
  x.clear(); z.clear(); y.clear(); const i32 X = q.first * 40000 + 20000, Z = q.second * 40000 + 20000; size_t left = 0, at = 0; C3 was = {}; for (const C3& p : P) { const C3 r = {p.x - X, p.z - Z, p.y - base}; for (i32 v : {r.x, r.z, r.y}) if (v < -32000 || v > 32000) die("square " + at_(q) + ": something in it lies more than 320 m from its middle, or from the middle of its heights"); if (!left) { was = {}; left = n ? (*n)[at++] : 1; } x.push_back((i16)(r.x - was.x)); z.push_back((i16)(r.z - was.z)); y.push_back((i16)(r.y - was.y)); was = r; left--; }
}
int main(int n, char** v) {
  const string N_CITY = n == 5 && !strcmp(v[3], "--city") ? v[4] : ""; if (n != 3 && N_CITY.empty()) { fprintf(stderr, "lanes_ways <lanes> <folder of squares> [--city <folder of the city's>]\n"); return 2; } readIn(v[1]); const string D = v[2]; vector<Sq> Q; std::set<Sq> cityOnly; DIR* d = opendir((D + "/n").c_str()); if (!d) die(D + "/n: not there"); while (dirent* e = readdir(d)) { int a, c, k = 0; if (sscanf(e->d_name, "%d_%d.gz%n", &a, &c, &k) == 2 && k && !e->d_name[k]) Q.push_back({a, c}); } closedir(d); if (Q.empty()) die(D + "/n: no squares");
  if (!N_CITY.empty()) { std::set<Sq> S(Q.begin(), Q.end()); LAND = S; for (Sq q : vector<Sq>(Q)) for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const Sq k = {q.first + i, q.second + j}; const string f = "/" + std::to_string(k.first) + "_" + std::to_string(k.second) + ".gz"; if (!access((N_CITY + "/t" + f).c_str(), R_OK)) CITY.emplace(k, gunzipped(N_CITY + "/t" + f)); if (!S.count(k) && !access((N_CITY + "/n" + f).c_str(), R_OK)) { S.insert(k); Q.push_back(k); cityOnly.insert(k); } } }
  { int a0 = 1 << 30, a1 = -a0, c0 = a0, c1 = -a0; for (Sq q : Q) { a0 = lo(a0, q.first); a1 = hi(a1, q.first); c0 = lo(c0, q.second); c1 = hi(c1, q.second); } vector<u8> is((a1 - a0 + 1) * (c1 - c0 + 1), 0); for (Sq q : Q) is[(q.second - c0) * (a1 - a0 + 1) + q.first - a0] = 1; squares::index(a0, c0, a1 - a0 + 1, c1 - c0 + 1, is.data());
    for (Sq q : Q) { const string f = "/" + std::to_string(q.first) + "_" + std::to_string(q.second) + ".gz", &W = cityOnly.count(q) ? N_CITY : D, F = gunzipped(W + "/f" + f), N = gunzipped(W + "/n" + f); areset(); squares::Head* H = 0; int sea = 0; for (; sea < 3 && !H; sea++) H = squares::open((const u8*)F.data(), (u32)F.size(), q.first, q.second, 1, sea); if (!H) die("f" + f + ": " + squares::SAID[squares::err]); squares::Head* G = squares::open((const u8*)N.data(), (u32)N.size(), q.first, q.second, 0, sea - 1, H); if (!G) die("n" + f + ": " + squares::SAID[squares::err]); squares::Head* K = (squares::Head*)halloc(G->bytes); memcpy((void*)K, G, G->bytes); if (!squares::put(K)) die("n" + f + ": no place for it"); } }
  lanes(); corners(); joinCity(); trim(); nodes(); number(); writeLanes(); goOn(); writeNodes(); walks();
  mkdir((D + "/t").c_str(), 0755); size_t bytes = 0, raw = 0; int nl = 0, nj = 0;
  double km = 0, wx = 0, wz = 0, most = -1; vector<double> off; int astray = 0, over = 0, all = 0;
  for (auto& [q, s] : S_) {
    areset(); Raw R = {}; R.a = q.first; R.c = q.second; i32 y0 = 1 << 30, y1 = -(1 << 30); for (const vector<C3>* L : {&s.c.l, &s.c.t, &s.c.w, &s.c.j, &s.c.p, &s.c.s}) for (const C3& p : *L) { y0 = lo(y0, p.y); y1 = hi(y1, p.y); } R.base = y1 < y0 ? 0 : y1 - y0 < 30000 ? y0 : y0 + (y1 - y0) / 2;
    steps(q, R.base, s.c.l, &s.l_n, s.l_x, s.l_z, s.l_y); steps(q, R.base, s.c.t, &s.t_n, s.t_x, s.t_z, s.t_y); steps(q, R.base, s.c.w, &s.w_n, s.w_x, s.w_z, s.w_y); steps(q, R.base, s.c.j, 0, s.j_x, s.j_z, s.j_y); steps(q, R.base, s.c.p, 0, s.p_x, s.p_z, s.p_y); steps(q, R.base, s.c.s, 0, s.s_x, s.s_z, s.s_y);
    for (i32& k : R.n) k = -1;
#define GIVE_(name, T, g) if (R.n[g] >= 0 && R.n[g] != (i32)s.name.size()) die("square " + at_(q) + ": " #name " is of another length than what goes with it"); R.n[g] = (i32)s.name.size(); s.name.push_back(0); R.name = s.name.data();
    WAYS_IN(GIVE_)
#undef GIVE_
    string text; for (int k : s.names) { text += NAMES[k]; text += '\0'; } R.names = (i32)s.names.size(); R.chars = (i32)text.size(); R.text = (u8*)text.data(); Out io; string p, z; try { p = packed(R, io); z = gzip(p); } catch (const Bad& e) { die("square " + at_(q) + ": " + e.why); }
    const string f = D + "/t/" + std::to_string(q.first) + "_" + std::to_string(q.second) + ".gz"; FILE* h = fopen(f.c_str(), "wb"); if (!h || fwrite(z.data(), 1, z.size(), h) != z.size() || fclose(h)) die(f + ": cannot be written"); bytes += z.size(); raw += p.size();
    /* opened as the game opens it, and driven along: how far its lanes and turns are off the ground */
    areset(); const ways::Head* H = ways::open((const u8*)p.data(), (u32)p.size(), q.first, q.second); if (!H) die(f + ": does not open (" + std::to_string(ways::err) + ", " + ways::errAt + ")"); nl += H->nl; nj += H->nj;
    for (int k = 0; k < H->nl + H->nt; k++) { const ways::Line& l = H->ln(k); const ways::P3* P3_ = H->of<ways::P3>(H->pt) + l.at; if (k < H->nl) km += l.len / 1000; if (l.kind == 3 && l.joint < 0) continue; for (int e = 0; e + 1 < l.n; e++) { const ways::P3 &a = P3_[e], &b = P3_[e + 1]; const int m = (int)hi(1, std::ceil((b.s - a.s) / .3)); for (int i = 0; i < m; i++) { const double t = (double)i / m, y = H->py(a) + (b.y - a.y) * t / 100; squares::Face g; if (!squares::at(H->px(a) + (b.x - a.x) * t / 100, H->pz(a) + (b.z - a.z) * t / 100, y, g, .5)) { astray++; continue; } off.push_back(ab(y - g.y)); all++; if (off.back() > most) { most = off.back(); wx = H->px(a) + (b.x - a.x) * t / 100; wz = H->pz(a) + (b.z - a.z) * t / 100; } over += g.kind != squares::ROAD && g.kind != squares::DECK && g.kind != squares::FLOOR && g.kind < squares::WHITE; } } }
  }
  std::sort(off.begin(), off.end()); double old = 0; for (const Lane_& l : L_) old += l.L.back().s; double inside = 0; for (const auto& t : TURNS) for (size_t k = 1; k < t.size(); k++) inside += hyp2(t[k].x - t[k - 1].x, t[k].z - t[k - 1].z) / 1e5;
  printf("%zu squares with ways: %d lanes (%zu before they were cut), %.1f km and %.1f km of turns; the old lanes %.1f km\n%d junctions (%d lanes between them left out), %zu with lights, %d turns, %d meetings; walks: %d along pavements, %d round corners, %d over roads, %.1f km\n", S_.size(), nl, L_.size(), km, inside, old / 1000, nj, nInner, I.key.size(), nTurn, nMeet, nWalk[0], nWalk[1], nWalk[2], mWalk / 1000);
  if (!off.empty()) printf("off the ground: %.1f cm at most (at %.1f, %.1f), 99 %% under %.1f cm; %.2f %% of the way not on tarmac, %d places off the squares\n", off.back() * 100, wx, wz, off[(size_t)(off.size() * .99)] * 100, 100. * over / all, astray); if (!CITY.empty()) { printf("at the city: %d places where a lane is cut; %d of its lanes come to from here, %d lead here; %d ends that meet none of its:", nCuts, nTo, nFrom, nAlone); for (const string& a : alone) printf(" (%s)", a.c_str()); printf("\n"); } printf("%.1f KB, %.1f KB unpacked\n", bytes / 1e3, raw / 1e3); return 0;
}

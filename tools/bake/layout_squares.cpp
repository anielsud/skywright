/* A place's old baked roads as squares, the second half: what tools/bake/layout_cut.mjs cut (its head has the form) made into the two meshes a square that tools/bake/squares.cpp reads, near and far.
     tools/bake/layout_squares.sh <place>      runs all of it
     layout_squares <folder of .cut files> <folder>  [near cm] [far cm]      writes <folder>/n and <folder>/f
   Near: the open ground without the points it does not need (none moves more than `near`); roads, pavements and structures as they are. Far: the near one's surface thinned to `far`, its kinds' borders
   too. The square's own border keeps every point in both, so any square fits any neighbour; beside one that the game makes (kern/bare.h) it is first given that one's points (fitted). A far point is always a near one: points only go, none is moved. */
#include "../../kern/squares.h"
#include "../../kern/bare.h"
#include "../../kern/fmath.h"
#include "meshoptimizer.h"
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <dirent.h>
#include <map>
#include <set>
#include <string>
#include <sys/stat.h>
#include <unordered_map>
#include <vector>
#include <zlib.h>
namespace placed { static void forget() {} }
extern "C" double p_clock() { return 0; }
using std::string; using std::vector; typedef vector<u8> Bytes;
static void die(const string& s) { fprintf(stderr, "%s\n", s.c_str()); exit(1); }
struct Corner { u16 x, y, z, k; };
struct Spot { i32 x, y, z, k; };
struct Mesh { vector<Spot> v; vector<u32> I; };
struct Line { u32 yellow, wide; vector<Spot> p; }; struct Way { u32 track, hw; vector<i32> p; };
static void var(Bytes& b, u32 v) { while (v > 127) { b.push_back((u8)(v | 128)); v >>= 7; } b.push_back((u8)v); }
static void svar(Bytes& b, i32 v) { var(b, v < 0 ? (u32)(-(i64)v) * 2 - 1 : (u32)v * 2); }
static void word(Bytes& b, u32 v) { b.insert(b.end(), (u8*)&v, (u8*)&v + 4); }
static Mesh weld(const vector<Spot>& T) { Mesh M; std::unordered_map<u64, vector<u32>> at; for (const Spot& s : T) { vector<u32>& L = at[(u64)(u32)s.x << 40 ^ (u64)(u32)s.z << 20 ^ (u64)(u32)(s.y + (1 << 18)) << 5 ^ (u64)s.k]; u32 i = ~0u; for (u32 q : L) if (const Spot& o = M.v[q]; o.x == s.x && o.y == s.y && o.z == s.z && o.k == s.k) i = q; if (i == ~0u) { i = (u32)M.v.size(); M.v.push_back(s); L.push_back(i); } M.I.push_back(i); }
  vector<u32> J; for (size_t t = 0; t < M.I.size(); t += 3) if (M.I[t] != M.I[t + 1] && M.I[t + 1] != M.I[t + 2] && M.I[t] != M.I[t + 2]) J.insert(J.end(), {M.I[t], M.I[t + 1], M.I[t + 2]}); M.I = J; return M; }
/* fewer triangles of those that say so, no point of the edge of what is given touched */
static vector<Spot> thinned(const vector<Spot>& T, double cm) {
  if (T.empty() || !(cm > 0)) return T; const Mesh M = weld(T); vector<float> P; for (const Spot& s : M.v) { P.push_back((float)s.x); P.push_back((float)s.y); P.push_back((float)s.z); } const float sc = meshopt_simplifyScale(P.data(), M.v.size(), 12); vector<u32> O(M.I.size()); O.resize(meshopt_simplify(O.data(), M.I.data(), M.I.size(), P.data(), M.v.size(), 12, 0, (float)(cm / sc), meshopt_SimplifyLockBorder, 0));
  vector<Spot> R; for (size_t t = 0; t < O.size(); t += 3) { const Spot &a = M.v[O[t]], &b = M.v[O[t + 1]], &c = M.v[O[t + 2]]; R.insert(R.end(), {a, b, c}); } return R; }
/* a border's points made those of the squares beside it that the game makes: what they have and this hasn't put in, what this has and they haven't taken out */
static void fitted(vector<Spot>& T, const vector<i32>& w, const string& f) {
  const bare::Recipe& R = *(const bare::Recipe*)(w.data() + 2); if (w.size() < 3 || !bare::whole(R, (u32)(w.size() - 2) * 4)) die(f + ": its border is not as it was cut"); areset(); bare::At* B = anew<bare::At>(bare::borderMost(R));
  auto up = [](const Spot& a, const Spot& b, const Spot& c) { return (double)(b.z - a.z) * (c.x - a.x) - (double)(b.x - a.x) * (c.z - a.z); };
  for (int e = 0; e < 4; e++) {
    const bool ax = e < 2; const i32 at = e & 1 ? squares::SIDE_CM : 0; const int n = bare::border(R, e, B); auto on = [&](const Spot& s) { return (ax ? s.x : s.z) == at; }; auto t = [&](const Spot& s) { return ax ? s.z : s.x; };
    for (int k : {0, n - 1}) if (w[1] >> (ax ? (k ? 2 : 0) + e : (k ? 1 : 0) + (e & 1) * 2) & 1) for (Spot& s : T) if (on(s) && t(s) == B[k].t) s.y = B[k].y;
    if (!(w[0] >> e & 1)) continue; std::map<i32, i32> want; for (int k = 0; k < n; k++) want[B[k].t] = B[k].y; std::map<i32, bool> has; for (const Spot& s : T) if (on(s)) has[t(s)] = true;
    for (int k = 1; k < n - 1; k++) if (!has.count(B[k].t)) { bool done = false; const size_t m = T.size(); for (size_t q = 0; q < m && !done; q += 3) for (int i = 0; i < 3 && !done; i++) { const Spot a = T[q + i], b = T[q + (i + 1) % 3], c = T[q + (i + 2) % 3]; if (!on(a) || !on(b) || on(c) || B[k].t <= std::min(t(a), t(b)) || B[k].t >= std::max(t(a), t(b))) continue; const Spot p = {ax ? at : B[k].t, B[k].y, ax ? B[k].t : at, a.k}; T[q] = a; T[q + 1] = p; T[q + 2] = c; T.insert(T.end(), {p, b, c}); done = true; } if (!done) die(f + ": something is built on its border with a square that is only ground"); }
    for (Spot& s : T) if (on(s)) if (auto o = want.find(t(s)); o != want.end()) s.y = o->second;
    for (const auto& [v, _] : has) if (!want.count(v)) {
      vector<Spot> G; vector<std::pair<Spot, Spot>> L; for (size_t q = 0; q < T.size(); q += 3) { int i = 0; while (i < 3 && !(on(T[q + i]) && t(T[q + i]) == v)) i++; if (i == 3) G.insert(G.end(), {T[q], T[q + 1], T[q + 2]}); else L.push_back({T[q + (i + 1) % 3], T[q + (i + 2) % 3]}); }
      auto same = [](const Spot& a, const Spot& b) { return a.x == b.x && a.z == b.z; }; vector<Spot> P; for (size_t i = 0; i < L.size() && P.empty(); i++) { bool first = true; for (const auto& o : L) first &= !same(o.second, L[i].first); if (first) P = {L[i].first, L[i].second}; }
      for (bool more = !P.empty(); more;) { more = false; for (const auto& o : L) if (same(o.first, P.back())) { P.push_back(o.second); more = P.size() <= L.size(); break; } } if (P.size() != L.size() + 1 || !on(P.front()) || !on(P.back())) die(f + ": the ground along its border is not whole");
      while (P.size() > 2) { int best = -1; double most = 0; const int m = (int)P.size(); for (int i = 0; i < m; i++) { const Spot &a = P[(i + m - 1) % m], &b = P[i], &c = P[(i + 1) % m]; const double A = up(a, b, c); if (A <= 0) continue; bool in = false; for (int q = 0; q < m && !in; q++) if (const Spot& s = P[q]; !same(s, a) && !same(s, b) && !same(s, c)) in = up(a, b, s) >= 0 && up(b, c, s) >= 0 && up(c, a, s) >= 0; if (in) continue; auto far = [](const Spot& p, const Spot& q) { return (double)(p.x - q.x) * (p.x - q.x) + (double)(p.z - q.z) * (p.z - q.z); }; const double fit = A / (far(a, b) + far(b, c) + far(c, a)); if (fit > most) { most = fit; best = i; } }
        if (best < 0) die(f + ": the ground along its border cannot be closed"); G.insert(G.end(), {P[(best + m - 1) % m], P[best], P[(best + 1) % m]}); P.erase(P.begin() + best); } T = G; }
  }
}
/* (tall: the whole square is over 655 m from its lowest point to its highest: heights in steps of 2 cm, squares.cpp; layout_cut.mjs made them even) */
static Bytes meshOf(const vector<Spot>& T, bool tall) {
  const i32 up = tall ? 2 : 1;
  Bytes o; if (T.empty()) return o; const Mesh M = weld(T); i32 lo = 1 << 30, hi = -(1 << 30); for (const Spot& s : M.v) { lo = std::min(lo, s.y); hi = std::max(hi, s.y); } if (hi - lo > 65535 * up) die("a square over 1310 m from its lowest point to its highest: its heights cannot say that"); if (tall) for (const Spot& s : M.v) if (s.y & 1) die("an odd height in a square whose heights go by 2 cm"); vector<Corner> C; for (const Spot& s : M.v) C.push_back({(u16)s.x, (u16)((s.y - lo) / up), (u16)s.z, (u16)s.k});
  Bytes vb(meshopt_encodeVertexBufferBound(C.size(), 8)), ib(meshopt_encodeIndexBufferBound(M.I.size(), C.size())); vb.resize(meshopt_encodeVertexBuffer(vb.data(), vb.size(), C.data(), C.size(), 8)); ib.resize(meshopt_encodeIndexBuffer(ib.data(), ib.size(), M.I.data(), M.I.size())); for (u32 h : {(u32)C.size() | (tall ? 1u << 30 : 0u), (u32)M.I.size(), (u32)lo, (u32)vb.size(), (u32)ib.size()}) word(o, h); o.insert(o.end(), vb.begin(), vb.end()); o.insert(o.end(), ib.begin(), ib.end()); return o; }
/* does a pavement's edge lie along its street's own (hw from its middle)? */
static bool along(const Spot& p, const Spot& q, const vector<Way>& Y) {
  const double NEAR = 6; auto off = [&](const Spot& s, const Way& y, size_t k) { const double ax = y.p[k], az = y.p[k + 1], dx = y.p[k + 2] - ax, dz = y.p[k + 3] - az, l = std::hypot(dx, dz); if (!(l > 0)) return 1e9; const double u = ((s.x - ax) * dx + (s.z - az) * dz) / l; return u < -NEAR || u > l + NEAR ? 1e9 : std::fabs(std::fabs((s.x - ax) * dz - (s.z - az) * dx) / l - y.hw); };
  for (const Way& y : Y) if (!y.track) { double a = 1e9, b = 1e9; for (size_t k = 0; k + 3 < y.p.size(); k += 2) { a = std::min(a, off(p, y, k)); b = std::min(b, off(q, y, k)); } if (a < NEAR && b < NEAR) return true; } return false; }
/* the kerbs: runs along the pavement's edge where a kerb goes down from it, the pavement on their right (squares.h lay); and where the carriageway lies right against it, along its street: the old roads have no kerb's own face near a
   chunk's border and in tight corners, but were drawn with the first 35 cm of every pavement as its kerb */
static Bytes kerbsOf(const vector<Spot>& T, const vector<Way>& Y) {
  Bytes o, l[2]; if (T.empty()) return o; const Mesh M = weld(T); auto spot = [&](u32 i) { const Spot& s = M.v[i]; return (u64)(u32)s.x << 40 ^ (u64)(u32)s.z << 20 ^ (u64)(u32)(s.y + (1 << 18)); }; auto edge = [&](u32 a, u32 b) { const u64 p = spot(a), q = spot(b); return std::make_pair(std::min(p, q), std::max(p, q)); };
  std::map<std::pair<u64, u64>, int> side; for (size_t t = 0; t < M.I.size(); t += 3) if (M.v[M.I[t]].k == squares::KERB) for (int e = 0; e < 3; e++) side[edge(M.I[t + e], M.I[t + (e + 1) % 3])]++;
  std::set<std::pair<u64, u64>> flush; for (size_t t = 0; t < M.I.size(); t += 3) if (M.v[M.I[t]].k == squares::ROAD) for (int e = 0; e < 3; e++) flush.insert(edge(M.I[t + e], M.I[t + (e + 1) % 3]));
  std::map<u32, vector<u32>> next; std::map<u32, int> in; for (size_t t = 0; t < M.I.size(); t += 3) if (M.v[M.I[t]].k == squares::WALK) for (int e = 0; e < 3; e++) { u32 a = M.I[t + e], b = M.I[t + (e + 1) % 3], c = M.I[t + (e + 2) % 3]; if (!side.count(edge(a, b)) && !(flush.count(edge(a, b)) && along(M.v[a], M.v[b], Y))) continue;
    const Spot &p = M.v[a], &q = M.v[b], &r = M.v[c]; if ((i64)(r.z - p.z) * (q.x - p.x) - (i64)(r.x - p.x) * (q.z - p.z) > 0) std::swap(a, b); next[a].push_back(b); in[b]++; }
  i32 was = 0; auto run = [&](u32 a) { vector<u32> R{a}; for (auto f = next.find(a); f != next.end() && !f->second.empty(); f = next.find(a)) { a = f->second.back(); f->second.pop_back(); R.push_back(a); } if (R.size() < 2) return; var(l[0], (u32)R.size() - 2); for (u32 i : R) { svar(l[1], (i32)i - was); was = (i32)i; } };
  vector<u32> A; for (const auto& e : next) A.push_back(e.first); for (u32 a : A) if (!in.count(a)) while (!next[a].empty()) run(a); for (u32 a : A) while (!next[a].empty()) run(a);
  if (l[0].empty()) return o; for (const Bytes& b : l) { word(o, (u32)b.size()); o.insert(o.end(), b.begin(), b.end()); } return o; }
static Bytes linesOf(vector<Line> L, const vector<Way>& Y) {
  Bytes o, l[5]; if (L.empty() && Y.empty()) return o; { i32 x = 0, z = 0; for (const Way& y : Y) { var(l[4], (u32)y.p.size() / 2 - 2); var(l[4], (y.hw + 2) / 5 << 1 | y.track); for (size_t k = 0; k < y.p.size(); k += 2) { svar(l[4], y.p[k] - x); svar(l[4], y.p[k + 1] - z); x = y.p[k]; z = y.p[k + 1]; } } } std::stable_sort(L.begin(), L.end(), [](const Line& a, const Line& b) { return a.yellow < b.yellow; }); i32 x = 0, y = 0, z = 0; u32 was = 0; for (const Line& s : L) { if (s.yellow != was) x = y = z = 0; was = s.yellow; var(l[0], (u32)(s.p.size() - 2) << 1 | s.yellow); var(l[0], s.wide); for (const Spot& p : s.p) { svar(l[1], p.x - x); svar(l[2], p.y - y); svar(l[3], p.z - z); x = p.x; y = p.y; z = p.z; } }
  for (const Bytes& b : l) { word(o, (u32)b.size()); o.insert(o.end(), b.begin(), b.end()); } return o; }
static size_t put(const string& f, const Bytes& surface, const Bytes& kerbs, const Bytes& lines, const Bytes& rest) { Bytes b; for (const Bytes* g : {&surface, &kerbs, &lines, &rest}) { word(b, (u32)g->size()); b.insert(b.end(), g->begin(), g->end()); } gzFile z = gzopen(f.c_str(), "wb9"); if (!z || gzwrite(z, b.data(), (unsigned)b.size()) != (int)b.size() || gzclose(z) != Z_OK) die(f + ": cannot be written"); struct stat s; stat(f.c_str(), &s); return (size_t)s.st_size; }
int main(int n, char** v) {
  if (n < 3) { fprintf(stderr, "usage: layout_squares <cut> <out> [near cm] [far cm]\n"); return 2; } const string in = v[1], out = v[2]; const double near = n > 3 ? atof(v[3]) : 5, far = n > 4 ? atof(v[4]) : 40; for (const char* k : {"", "/n", "/f"}) mkdir((out + k).c_str(), 0755);
  DIR* d = opendir(in.c_str()); if (!d) die(in + ": not there"); vector<string> F; while (dirent* e = readdir(d)) { int a, c, k = 0; if (sscanf(e->d_name, "%d_%d.cut%n", &a, &c, &k) == 2 && k && !e->d_name[k]) F.push_back(e->d_name); } closedir(d); if (F.empty()) die(in + ": no squares"); double was = 0, had[2] = {}, size[2] = {}; const double t0 = 0; (void)t0;
  for (const string& f : F) {
    FILE* u = fopen((in + "/" + f).c_str(), "rb"); if (!u) die(f); fseek(u, 0, SEEK_END); vector<i32> w(ftell(u) / 4); rewind(u); if (fread(w.data(), 4, w.size(), u) != w.size()) die(f + ": cut short"); fclose(u); const i32* p = w.data() + 3; const i32 *const end = w.data() + w.size();
    vector<Spot> soft, hard, built; for (i32 t = 0; t < w[0]; t++, p += 10) { const i32 k = p[9]; vector<Spot>& G = k == squares::GROUND ? soft : squares::KINDS[k].flags & squares::FLAT || k == squares::KERB ? hard : built; for (int e = 0; e < 3; e++) G.push_back({p[e * 3], p[e * 3 + 1], p[e * 3 + 2], k}); } vector<Line> L; for (i32 q = 0; q < w[1]; q++) { Line l{(u32)p[1], (u32)p[2], {}}; const i32 m = p[0]; p += 3; for (i32 k = 0; k < m; k++, p += 3) l.p.push_back({p[0], p[1], p[2], 0}); L.push_back(l); } vector<Way> Y; for (i32 q = 0; q < w[2]; q++) { Y.push_back({(u32)p[1], (u32)p[2], vector<i32>(p + 3, p + 3 + p[0] * 2)}); p += 3 + p[0] * 2; } if (p != end) die(f + ": not as it was cut");
    { const string g = in + "/" + f.substr(0, f.size() - 3) + "edge"; FILE* e = fopen(g.c_str(), "rb"); if (!e) die(g + ": not there"); fseek(e, 0, SEEK_END); vector<i32> b(ftell(e) / 4); rewind(e); if (fread(b.data(), 4, b.size(), e) != b.size()) die(g + ": cut short"); fclose(e); fitted(soft, b, f); }
    vector<Spot> N = thinned(soft, near); N.insert(N.end(), hard.begin(), hard.end()); vector<Spot> A = thinned(N, far); i32 y0 = 1 << 30, y1 = -y0; for (const auto* G : {&N, &built}) for (const Spot& s : *G) { y0 = std::min(y0, s.y); y1 = std::max(y1, s.y); } const bool tall = y1 - y0 > 65535; const Bytes b = meshOf(built, tall), l = linesOf(L, Y), none; const string g = "/" + f.substr(0, f.size() - 3) + "gz"; was += w[0]; had[0] += (double)(N.size() + built.size()) / 3; had[1] += (double)(A.size() + built.size()) / 3; size[0] += (double)put(out + "/n" + g, meshOf(N, tall), kerbsOf(N, Y), l, b); size[1] += (double)put(out + "/f" + g, meshOf(A, tall), {}, none, b);
  }
  printf("%zu squares: %.0f triangles, near %.0f (%.1f MB), far %.0f (%.1f MB)\n", F.size(), was, had[0], size[0] / 1e6, had[1], size[1] / 1e6); return 0;
}

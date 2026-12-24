/* New York's placed parts packed for the game (kern/parts.h reads them; docs there): elevated and ground railways, bridge piers, railings, barriers, tunnel
   fronts, lamps, signals, signs, trees' places, hydrants, benches. The bake leaves them as sets, each a folder with a library (parts.bin.gz) and a file of
   places a square (<a>_<c>.bin.gz: tools/proto/plan/design_els.py, design_rail.py, design_props.py). Here:

     clang++ -std=c++17 -O2 tools/bake/parts.cpp -lz -o <somewhere>/parts
     parts library <out.gz> tools/bake/parts.txt <set folder>...           the game's library, from the sets' own: a later folder's part of the same name
                                                                          takes the place of an earlier one's, and NAME~2, NAME~3 ... are more shapes of NAME:
                                                                          each place takes one of them. A better model is a folder with only a parts.bin.gz
     parts squares <squares folder> <set folder>... [--only a,c a,c ...]  all sets' places in one file a square (<squares folder>/p/<a>_<c>.gz), and the parts'
                                                                          names in the order the files number them (p/names.txt, for squares_index.mjs)
   A run of the same piece end to end (track, walks, railings, decks) also gets places of its own, as few long pieces as follow it within TURN: what is drawn of
   it further off (marked `run`; the pieces of a run are marked too). Runs end at the 50 m cells' edges, so that a cell changes from one to the other whole. */
#include <zlib.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dirent.h>
#include <map>
#include <set>
#include <string>
#include <sys/stat.h>
#include <unordered_map>
#include <vector>
typedef uint8_t u8; typedef int8_t i8; typedef uint16_t u16; typedef int16_t i16; typedef uint32_t u32; typedef int32_t i32; using std::string; using std::vector;
static const double SIDE = 400, CELL = 50, TURN = .25, RISE = .1, GAP = .15, PI2 = 6.283185307179586;
[[noreturn]] static void die(const string& s) { fprintf(stderr, "parts: %s\n", s.c_str()); exit(1); }

static string gz(const string& f, bool must = true) {
  gzFile g = gzopen(f.c_str(), "rb"); if (!g) { if (must) die(f + ": not there"); return ""; } string o; char b[1 << 16]; int n; while ((n = gzread(g, b, sizeof b)) > 0) o.append(b, (size_t)n); if (n < 0) die(f + ": broken"); gzclose(g); return o;
}
static size_t save(const string& f, const string& d) { /* (one member, no name or time: the same bytes give the same file) */
  z_stream z = {}; if (deflateInit2(&z, 9, Z_DEFLATED, 31, 9, Z_DEFAULT_STRATEGY) != Z_OK) die("zlib"); string o(deflateBound(&z, d.size()) + 32, 0); z.next_in = (Bytef*)d.data(); z.avail_in = (uInt)d.size(); z.next_out = (Bytef*)o.data(); z.avail_out = (uInt)o.size(); if (deflate(&z, Z_FINISH) != Z_STREAM_END) die("zlib"); o.resize(z.total_out); deflateEnd(&z);
  FILE* h = fopen(f.c_str(), "wb"); if (!h || fwrite(o.data(), 1, o.size(), h) != o.size()) die(f + ": cannot be written"); fclose(h); return o.size();
}
// as much JSON as the sets' headers are written in
struct J { char k = 'n'; double v = 0; string s; vector<J> a; vector<std::pair<string, J>> o; const J* at(const char* n) const { for (auto& q : o) if (q.first == n) return &q.second; return nullptr; } };
struct Read {
  const char *p, *e; string file;
  void gap() { while (p < e && strchr(" \n\r\t", *p)) p++; } char peek() { gap(); if (p >= e) die(file + ": its header is cut short"); return *p; }
  void need(char c) { if (peek() != c) die(file + ": its header is broken"); p++; }
  string str() { need('"'); string s; while (p < e && *p != '"') { if (*p == '\\') die(file + ": a name with \\"); s += *p++; } need('"'); return s; }
  J any() { J j; const char c = peek(); if (c == '"') { j.k = 's'; j.s = str(); } else if (c == '[') { j.k = 'a'; p++; if (peek() == ']') p++; else for (;;) { j.a.push_back(any()); if (peek() == ',') { p++; continue; } need(']'); break; } }
    else if (c == '{') { j.k = 'o'; p++; if (peek() == '}') p++; else for (;;) { string k = str(); need(':'); j.o.push_back({k, any()}); if (peek() == ',') { p++; continue; } need('}'); break; } }
    else { char* q; j.k = 'v'; j.v = strtod(p, &q); if (q == p) die(file + ": its header is broken"); p = q; } return j; }
};
static J header(const string& b, const string& f, size_t& at) { u32 n; if (b.size() < 4) die(f + ": empty"); memcpy(&n, b.data(), 4); if (n > b.size() - 4) die(f + ": cut short"); Read r = {b.data() + 4, b.data() + 4 + n, f}; at = 4 + n; return r.any(); }

// ---- a set's library
struct Vtx { i16 x, y, z, kind; i8 n[4]; };
struct Shape { vector<Vtx> v; vector<u16> t; };
struct Part { string name; Shape s[2]; vector<string> with; };
static bool there(const string& f) { struct stat s; return !stat(f.c_str(), &s); }
static void libraryOf(const string& dir, vector<string>& kinds, std::map<string, Part>& P, vector<string>& order) {
  const string f = dir + "/parts.bin.gz", b = gz(f); size_t o; const J h = header(b, f, o); const J *K = h.at("kinds"), *V = h.at("vertices"), *X = h.at("indexes"), *Q = h.at("parts"), *W = h.at("with"); if (!K || !V || !X || !Q) die(f + ": not a library");
  const size_t nv = (size_t)V->v, ni = (size_t)X->v; if (b.size() < o + nv * 12 + ni * 2) die(f + ": cut short"); const char *v = b.data() + o, *n = v + nv * 8, *x = n + nv * 4; vector<int> kind; for (auto& k : K->a) { auto i = std::find(kinds.begin(), kinds.end(), k.s); if (i == kinds.end()) { kinds.push_back(k.s); i = kinds.end() - 1; } kind.push_back((int)(i - kinds.begin())); }
  for (auto& q : Q->o) { Part p; p.name = q.first; for (int l = 0; l < 2; l++) { const J& a = q.second.a.at(l); const size_t v0 = (size_t)a.a[0].v, m = (size_t)a.a[1].v, i0 = (size_t)a.a[2].v, k = (size_t)a.a[3].v; if (v0 + m > nv || i0 + k > ni) die(f + ": " + p.name + " is outside it");
      for (size_t i = 0; i < m; i++) { Vtx w; i16 c[4]; memcpy(c, v + (v0 + i) * 8, 8); memcpy(w.n, n + (v0 + i) * 4, 4); w.x = c[0]; w.y = c[1]; w.z = c[2]; if (c[3] < 0 || (size_t)c[3] >= kind.size()) die(f + ": " + p.name + ": a kind that isn't there"); w.kind = (i16)kind[c[3]]; p.s[l].v.push_back(w); }
      p.s[l].t.resize(k); memcpy(p.s[l].t.data(), x + i0 * 2, k * 2); for (u16 t : p.s[l].t) if (t >= m) die(f + ": " + p.name + ": a corner that isn't there"); }
    if (W) if (const J* w = W->at(p.name.c_str())) for (auto& s : w->a) p.with.push_back(s.s);
    if (!P.count(p.name)) order.push_back(p.name); P[p.name] = p; }
}
// what tells pieces apart that only differ in their length: the far shape seen end on. "": not the same from end to end
static string sectionOf(const Part& p) { const Shape& s = p.s[1]; int a = 32767, b = -32768; for (auto& v : s.v) { a = std::min<int>(a, v.z); b = std::max<int>(b, v.z); } std::set<std::array<int, 4>> e[2]; for (auto& v : s.v) { if (v.z != a && v.z != b) return ""; e[v.z == b].insert({v.x, v.y, v.kind, 0}); } if (e[0] != e[1]) return ""; string o; for (auto& q : e[0]) { char t[64]; snprintf(t, sizeof t, "%d %d %d,", q[0], q[1], q[2]); o += t; } return o; }
static void spanOf(const Part& p, double& a, double& b) { a = 1e9; b = -1e9; for (auto& v : p.s[0].v) { a = std::min(a, v.z / 1000.); b = std::max(b, v.z / 1000.); } }

// ---- the game's library (kern/parts.h Lib: the same words)
struct Kind { char name[16]; float rgb[3], rough, metal, lit; };
enum { SOLID = 1, BREAKS = 2, HANGS = 4, LAMP = 8, SIGNAL = 16, TREE = 32, FLOOR = 64 };
static const int QUADS = 6; // (a cluster: what one instance draws)
struct Out { char name[24]; i16 lo[3], hi[3]; float face[3], thin, lamp[3]; u16 at[3], n[3], box, boxes; u8 flags, age, more, kind; i32 with; }; // (mm; face: how much there is of it to see along x, y, z, m2; at, n: its clusters, near, far, farthest; more: how many shapes follow that are also it; kind: 1 the same from end to end)
struct Quad { Vtx v[4]; double area; };
static double hexf(const char* h, int k) { char t[3] = {h[k * 2], h[k * 2 + 1], 0}; const double c = strtol(t, 0, 16) / 255.; return c <= .04045 ? c / 12.92 : pow((c + .055) / 1.055, 2.4); }
static vector<Quad> quads(const Shape& s) { /* (two triangles of one flat face that share a side are a quad; one left alone is a quad with a corner twice) */
  const int n = (int)s.t.size() / 3; vector<char> used((size_t)n); vector<Quad> o; auto at = [&](int t, int k) { return s.v[s.t[(size_t)t * 3 + (size_t)k % 3]]; }; auto same = [](const Vtx& a, const Vtx& b) { return a.x == b.x && a.y == b.y && a.z == b.z && a.kind == b.kind && abs(a.n[0] - b.n[0]) < 3 && abs(a.n[1] - b.n[1]) < 3 && abs(a.n[2] - b.n[2]) < 3; };
  auto area = [](const Vtx& a, const Vtx& b, const Vtx& c) { const double ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; return sqrt(x * x + y * y + z * z) / 2e6; };
  for (int i = 0; i < n; i++) { if (used[(size_t)i]) continue; used[(size_t)i] = 1; Quad q = {{at(i, 0), at(i, 1), at(i, 2), at(i, 2)}, area(at(i, 0), at(i, 1), at(i, 2))}; bool got = false;
    for (int j = i + 1; j < n && !got; j++) if (!used[(size_t)j]) for (int a = 0; a < 3 && !got; a++) for (int b = 0; b < 3 && !got; b++) if (same(at(i, a), at(j, b + 1)) && same(at(i, a + 1), at(j, b))) { used[(size_t)j] = 1; got = true; /* (a, d, b, c of the two: the shared side is the quad's own 0-2) */ q = {{at(i, a + 1), at(i, a + 2), at(i, a), at(j, b + 2)}, q.area + area(at(j, 0), at(j, 1), at(j, 2))}; }
    o.push_back(q); }
  return o;
}
struct Lib { vector<Vtx> v; vector<i16> box; };
static void clusters(const vector<Quad>& q, Lib& L, u16& at, u16& n) { at = (u16)(L.v.size() / (QUADS * 4)); for (auto& k : q) for (auto& c : k.v) L.v.push_back(c); while (L.v.size() % (QUADS * 4)) L.v.push_back(q.empty() ? Vtx{} : q[0].v[0]); n = (u16)(L.v.size() / (QUADS * 4) - at); }
// the boxes it is run into by: of each piece of its far shape (what hangs together by its corners) its own, and of one that is no box, slices of it along its longest side
static void boxesOf(const Shape& s, Lib& L, u16& at, u16& n) {
  at = (u16)(L.box.size() / 6); const size_t m = s.v.size(); vector<int> g(m); for (size_t i = 0; i < m; i++) g[i] = (int)i; auto root = [&](int i) { while (g[(size_t)i] != i) i = g[(size_t)i]; return i; }; std::map<std::array<int, 3>, int> first; for (size_t i = 0; i < m; i++) { auto r = first.insert({{s.v[i].x, s.v[i].y, s.v[i].z}, (int)i}); if (!r.second) g[(size_t)root((int)i)] = root(r.first->second); } for (size_t t = 0; t < s.t.size(); t += 3) for (int k = 1; k < 3; k++) g[(size_t)root(s.t[t + (size_t)k])] = root(s.t[t]);
  std::map<int, vector<size_t>> tri; for (size_t t = 0; t < s.t.size(); t += 3) tri[root(s.t[t])].push_back(t);
  for (auto& c : tri) { int lo[3] = {99999, 99999, 99999}, hi[3] = {-99999, -99999, -99999}; auto P = [&](size_t t, int k, int e) { const Vtx& v = s.v[s.t[t + (size_t)k]]; return (int)(e == 0 ? v.x : e == 1 ? v.y : v.z); }; for (size_t t : c.second) for (int k = 0; k < 3; k++) for (int e = 0; e < 3; e++) { lo[e] = std::min(lo[e], P(t, k, e)); hi[e] = std::max(hi[e], P(t, k, e)); }
    bool box = true; for (size_t t : c.second) for (int k = 0; k < 3; k++) for (int e = 0; e < 3; e++) box = box && (P(t, k, e) == lo[e] || P(t, k, e) == hi[e]); auto put = [&](const double* a, const double* b) { for (int e = 0; e < 3; e++) L.box.push_back((i16)lround(a[e])); for (int e = 0; e < 3; e++) L.box.push_back((i16)lround(b[e])); };
    if (box) { const double a[3] = {(double)lo[0], (double)lo[1], (double)lo[2]}, b[3] = {(double)hi[0], (double)hi[1], (double)hi[2]}; put(a, b); continue; }
    int e = 0; for (int k = 1; k < 3; k++) if (hi[k] - lo[k] > hi[e] - lo[e]) e = k; const int N = 8; for (int i = 0; i < N; i++) { const double p = lo[e] + (hi[e] - lo[e]) * (double)i / N, q = lo[e] + (hi[e] - lo[e]) * (i + 1.) / N; double a[3] = {1e9, 1e9, 1e9}, b[3] = {-1e9, -1e9, -1e9};
      for (size_t t : c.second) for (int k = 0; k < 3; k++) { double A[3], B[3]; for (int d = 0; d < 3; d++) { A[d] = P(t, k, d); B[d] = P(t, (k + 1) % 3, d); } double u = 0, w = 1; const double D = B[e] - A[e]; if (D == 0) { if (A[e] < p || A[e] > q) continue; } else { double x = (p - A[e]) / D, y = (q - A[e]) / D; if (x > y) std::swap(x, y); u = std::max(u, x); w = std::min(w, y); if (u > w) continue; } for (double f : {u, w}) for (int d = 0; d < 3; d++) { const double v = A[d] + (B[d] - A[d]) * f; a[d] = std::min(a[d], v); b[d] = std::max(b[d], v); } }
      if (a[0] < b[0] + 1 && b[0] > -1e8) { a[e] = p; b[e] = q; put(a, b); } } }
  n = (u16)(L.box.size() / 6 - at);
}
static int library(const string& to, const string& looks, const vector<string>& sets) {
  vector<string> kinds, order; std::map<string, Part> P; for (auto& d : sets) libraryOf(d, kinds, P, order); struct Look { vector<vector<string>> w; }; std::map<string, vector<string>> K; vector<std::pair<string, vector<string>>> W; FILE* f = fopen(looks.c_str(), "r"); if (!f) die(looks + ": not there"); char line[512];
  while (fgets(line, sizeof line, f)) { vector<string> w; bool hash = false; for (char* t = strtok(line, " \t\n"); t && !hash; t = strtok(0, " \t\n")) { if (w.empty() && *t == '#') hash = true; else w.push_back(t); } if (w.empty()) continue; if (w[0] == "kind" && w.size() == 6 && w[2].size() == 7) K[w[1]] = w; else if (w[0] == "part" && w.size() > 2) W.push_back({w[1], vector<string>(w.begin() + 2, w.end())}); else die(looks + ": " + w[0] + " " + (w.size() > 1 ? w[1] : "") + ": not a line of it"); } fclose(f);
  /* (a part's other shapes right after it) */ vector<string> names; for (auto& n : order) if (n.find('~') == string::npos) { names.push_back(n); for (int k = 2; P.count(n + "~" + std::to_string(k)); k++) names.push_back(n + "~" + std::to_string(k)); } for (auto& n : order) if (std::find(names.begin(), names.end(), n) == names.end()) die(n + ": a shape of nothing");
  kinds.push_back("state"); const int state = (int)kinds.size() - 1; vector<Kind> kd; for (auto& k : kinds) { auto i = K.find(k); if (i == K.end()) die(looks + ": no kind " + k); Kind o = {}; if (k.size() > 15) die(k + ": too long a name"); strcpy(o.name, k.c_str()); for (int e = 0; e < 3; e++) o.rgb[e] = (float)hexf(i->second[2].c_str() + 1, e); o.rough = (float)atof(i->second[3].c_str()); o.metal = (float)atof(i->second[4].c_str()); o.lit = (float)atof(i->second[5].c_str()); kd.push_back(o); }
  Lib L; vector<Out> R; for (auto& n : names) {
    const Part& p = P[n]; Out o = {}; if (n.size() > 23) die(n + ": too long a name"); strcpy(o.name, n.c_str()); o.thin = 1; o.with = -1; for (int e = 0; e < 3; e++) { o.lo[e] = 32767; o.hi[e] = -32768; } for (auto& s : p.s) for (auto& v : s.v) { const i16 c[3] = {v.x, v.y, v.z}; for (int e = 0; e < 3; e++) { o.lo[e] = std::min(o.lo[e], c[e]); o.hi[e] = std::max(o.hi[e], c[e]); } }
    const string base = n.substr(0, n.find('~')); for (auto& w : W) { const string& q = w.first; if (q.back() == '*' ? base.compare(0, q.size() - 1, q, 0, q.size() - 1) : q != base) continue; for (size_t i = 0; i < w.second.size(); i++) { const string& t = w.second[i]; auto num = [&] { if (++i >= w.second.size()) die(looks + ": " + q + " " + t + ": a number short"); return (float)atof(w.second[i].c_str()); };
        if (t == "solid") o.flags |= SOLID; else if (t == "breaks") o.flags |= BREAKS; else if (t == "floor") o.flags |= FLOOR; else if (t == "hangs") o.flags |= HANGS; else if (t == "signal") o.flags |= SIGNAL; else if (t == "thin") o.thin = num(); else if (t == "lamp") { o.flags |= LAMP; for (float& c : o.lamp) c = num(); } else if (t == "tree") { o.flags |= TREE; if (++i >= w.second.size() || w.second[i].size() != 1 || !strchr("ymo", w.second[i][0])) die(looks + ": a tree is y, m or o"); o.age = (u8)w.second[i][0]; } else die(looks + ": " + t + ": not a word of it"); } }
    vector<Quad> q[3] = {quads(p.s[0]), quads(p.s[1]), {}}; const bool run = !sectionOf(p).empty(); o.kind = run; double fa[3] = {0, 0, 0}; for (auto& k : q[1]) for (int e = 0; e < 3; e++) fa[e] += k.area * abs(k.v[0].n[e]) / 127. / 2; for (int e = 0; e < 3; e++) o.face[e] = (float)fa[e];
    /* farthest: the six faces of the far shape there is most to see of (from below as much as from above is seldom; the ends of what is laid end to end, never) */
    q[2] = q[1]; std::stable_sort(q[2].begin(), q[2].end(), [&](const Quad& a, const Quad& b) { auto w = [&](const Quad& k) { const Vtx& v = k.v[0]; return k.area * (v.n[1] < -90 ? .5 : 1) * (run && abs(v.n[2]) > 90 ? .03 : 1); }; return w(a) > w(b); }); if (q[2].size() > (size_t)QUADS) q[2].resize((size_t)QUADS);
    /* (a signal's far shape has no lamps: one face of `state` before it, which the drawing puts where the lit one is) */
    if (o.flags & SIGNAL && std::any_of(q[0].begin(), q[0].end(), [&](const Quad& k) { return kinds[(size_t)k.v[0].kind] == "green"; })) { const i16 k = (i16)state, z = (i16)(o.hi[2] + 5), r = 125; Quad f = {{{(i16)-r, (i16)-r, z, k, {0, 0, 127, 0}}, {r, (i16)-r, z, k, {0, 0, 127, 0}}, {r, r, z, k, {0, 0, 127, 0}}, {(i16)-r, r, z, k, {0, 0, 127, 0}}}, 1}; for (int l = 1; l < 3; l++) { auto& L_ = q[l]; std::stable_sort(L_.begin(), L_.end(), [](const Quad& a, const Quad& b) { return a.area > b.area; }); if (L_.size() > 5) L_.resize(5); L_.push_back(f); } }
    if (o.flags & TREE) q[0] = q[1] = q[2] = {}; for (int l = 0; l < 3; l++) clusters(q[l], L, o.at[l], o.n[l]); if (o.flags & (SOLID | BREAKS)) boxesOf(p.s[1], L, o.box, o.boxes); if (o.flags & TREE) { o.box = (u16)(L.box.size() / 6); o.boxes = 0; } R.push_back(o); }
  for (size_t i = 0; i < R.size(); i++) { const string n = R[i].name; if (n.find('~') == string::npos) while (i + R[i].more + 1 < R.size() && string(R[i + R[i].more + 1].name).compare(0, n.size() + 1, n + "~") == 0) R[i].more++; const Part& p = P[n]; if (p.with.size() > 1) die(n + ": comes with more than one other part"); if (!p.with.empty()) { auto k = std::find(names.begin(), names.end(), p.with[0]); if (k == names.end()) die(n + ": comes with " + p.with[0] + ", which isn't there"); R[i].with = (i32)(k - names.begin()); } }
  const u32 head[8] = {0x3142494c /* LIB1 */, (u32)kd.size(), (u32)R.size(), (u32)(L.v.size() / (QUADS * 4)), (u32)(L.box.size() / 6), (u32)QUADS, sizeof(Kind), sizeof(Out)}; string o((const char*)head, sizeof head); auto add = [&](const void* p, size_t n) { o.append((const char*)p, n); while (o.size() & 3) o += '\0'; }; add(kd.data(), kd.size() * sizeof(Kind)); add(R.data(), R.size() * sizeof(Out)); add(L.v.data(), L.v.size() * sizeof(Vtx)); add(L.box.data(), L.box.size() * 2);
  const size_t z = save(to, o); printf("%zu parts, %zu kinds, %zu clusters, %zu boxes: %zu bytes (%zu open)\n", R.size(), kd.size(), L.v.size() / (QUADS * 4), L.box.size() / 6, z, o.size()); return 0;
}

// ---- the squares
struct Place { u16 q[8]; u32 tag; u8 run; int part; double x, y, z; }; // (run: 0 alone, 1 one of a run, 2 a run's own; x, y, z: m, from the square and the sea)
static int cellOf(const Place& p) { const int x = std::min(7, (int)(p.x / CELL)), z = std::min(7, (int)(p.z / CELL)); int m = 0; for (int k = 0; k < 3; k++) m |= (x >> k & 1) << (k * 2) | (z >> k & 1) << (k * 2 + 1); return m; } // (near ones have near numbers: four in a row are one of 100 m)
static int squaresOf(const string& to, const vector<string>& sets, const std::set<std::pair<int, int>>& only) {
  vector<string> kinds, order; std::map<string, Part> P; vector<std::map<string, Part>> each; for (auto& d : sets) { std::map<string, Part> Q; vector<string> o; libraryOf(d, kinds, Q, o); each.push_back(Q); for (auto& n : o) if (!P.count(n)) { order.push_back(n); P[n] = Q[n]; } } const vector<string>& names = order; std::map<string, int> num; for (size_t i = 0; i < names.size(); i++) num[names[i]] = (int)i;
  vector<string> section; vector<double> z0, z1; for (auto& n : names) { section.push_back(sectionOf(P[n])); double a, b; spanOf(P[n], a, b); z0.push_back(a); z1.push_back(b); }
  std::map<string, int> sec; vector<int> secOf; for (auto& s : section) { if (s.empty()) { secOf.push_back(-1); continue; } auto r = sec.insert({s, (int)sec.size()}); secOf.push_back(r.first->second); }
  std::set<std::pair<int, int>> S; for (auto& d : sets) { DIR* q = opendir(d.c_str()); if (!q) die(d + ": not there"); while (dirent* e = readdir(q)) { int a, c, k = 0; if (sscanf(e->d_name, "%d_%d.bin.gz%n", &a, &c, &k) == 2 && k && !e->d_name[k] && (only.empty() || only.count({a, c}))) S.insert({a, c}); } closedir(q); }
  mkdir(to.c_str(), 0755); mkdir((to + "/p").c_str(), 0755); size_t bytes = 0, was = 0; long places = 0, runs = 0, inRun = 0;
  for (auto& s : S) {
    vector<Place> L; const string file = std::to_string(s.first) + "_" + std::to_string(s.second);
    for (size_t d = 0; d < sets.size(); d++) { const string f = sets[d] + "/" + file + ".bin.gz"; if (!there(f)) continue; struct stat st; stat(f.c_str(), &st); was += (size_t)st.st_size; const string b = gz(f); size_t o; const J h = header(b, f, o); const J *B = h.at("base"), *N = h.at("sets"), *T = h.at("tags"); if (!B || !N) die(f + ": not a square"); size_t i = 0;
      for (auto& q : N->a) { const string& n = q.a.at(0).s; const size_t k = (size_t)q.a.at(1).v; if (!num.count(n)) die(f + ": no part " + n); if (b.size() < o + (i + k) * 16) die(f + ": cut short"); const J* t = T ? T->at(n.c_str()) : nullptr; if (t && t->a.size() != k) die(f + ": tags of " + n + " are not as many as its places");
        for (size_t j = 0; j < k; j++, i++) { Place p; memcpy(p.q, b.data() + o + i * 16, 16); p.tag = t ? (u32)t->a[j].v + 1 : 0; p.run = 0; p.part = num[n]; p.x = p.q[0] / 160.; p.y = B->v + p.q[1] / 160.; p.z = p.q[2] / 160.; L.push_back(p); } }
      if (b.size() != o + i * 16) die(f + ": longer than its places"); }
    if (L.empty()) continue;
    /* runs: each piece's far end is looked for among the others' near ends */
    struct End { double x, y, z; }; const size_t n0 = L.size(); auto end = [&](const Place& p, bool far) { const double t = p.q[3] / 65536. * PI2, k = (far ? z1 : z0)[(size_t)p.part], sz = p.q[6] / 1000., r = (p.q[7] - 32768) / 4000.; return End{p.x + sin(t) * sz * k, p.y + r * k, p.z + cos(t) * sz * k}; };
    std::unordered_map<long long, vector<u32>> at; auto key = [](int s_, int c, int x, int z) { return ((((long long)s_ * 64 + c) * 8192 + x) * 8192) + z; }; auto bin = [](double v) { return (int)floor(v / .5) + 100; };
    for (size_t i = 0; i < n0; i++) if (const int c = secOf[(size_t)L[i].part]; c >= 0) { const End e = end(L[i], false); at[key(c, cellOf(L[i]), bin(e.x), bin(e.z))].push_back((u32)i); }
    vector<int> next(n0, -1); vector<char> hasPrev(n0); for (size_t i = 0; i < n0; i++) { const int c = secOf[(size_t)L[i].part]; if (c < 0) continue; const End e = end(L[i], true); double best = GAP; int b = -1; const int bx = bin(e.x), bz = bin(e.z); for (int dx = -1; dx < 2; dx++) for (int dz = -1; dz < 2; dz++) { auto q = at.find(key(c, cellOf(L[i]), bx + dx, bz + dz)); if (q == at.end()) continue; for (u32 j : q->second) { if (j == i || hasPrev[j]) continue; const Place &A = L[i], &B = L[j]; if (abs(A.q[4] - B.q[4]) > 20 + A.q[4] / 40 || abs(A.q[5] - B.q[5]) > 20 + A.q[5] / 25) continue; const int t = abs((i16)(u16)(A.q[3] - B.q[3])); if (t > 1820 * 2) continue; const End g = end(B, false); const double w = sqrt((g.x - e.x) * (g.x - e.x) + (g.y - e.y) * (g.y - e.y) + (g.z - e.z) * (g.z - e.z)); if (w < best) { best = w; b = (int)j; } } } if (b >= 0) { next[i] = b; hasPrev[(size_t)b] = 1; } }
    vector<char> seen(n0); auto run = [&](const vector<u32>& R) { /* (as far as one straight piece follows it, then the next) */
      for (size_t i = 0; i < R.size();) { size_t best = i; const End A = end(L[R[i]], false); for (size_t j = i + 1; j < R.size(); j++) { const End B = end(L[R[j]], true); const double dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, l2 = dx * dx + dz * dz; bool ok = l2 > 1; for (size_t k = i; k < j && ok; k++) { const End m = end(L[R[k]], true); const double t = ((m.x - A.x) * dx + (m.z - A.z) * dz) / l2; ok = t > 0 && t < 1 && fabs((m.x - A.x) * dz - (m.z - A.z) * dx) / sqrt(l2) < TURN && fabs(A.y + dy * t - m.y) < RISE; } if (!ok) break; best = j; }
        if (best > i) { const End B = end(L[R[best]], true); Place p = L[R[(i + best) / 2]]; const double k = z1[(size_t)p.part] - z0[(size_t)p.part], dx = B.x - A.x, dz = B.z - A.z, l = sqrt(dx * dx + dz * dz), sz = l / k, r = (B.y - A.y) / k, f = -z0[(size_t)p.part] / k; double t = atan2(dx, dz) / PI2; t -= floor(t); const double x = A.x + dx * f, y = A.y + (B.y - A.y) * f, z = A.z + dz * f;
          if (sz < 65 && fabs(r) < 8 && x >= 0 && z >= 0 && x <= SIDE && z <= SIDE) { p.x = x; p.y = y; p.z = z; p.q[3] = (u16)((long)lround(t * 65536) & 65535); p.q[6] = (u16)lround(sz * 1000); p.q[7] = (u16)lround(r * 4000 + 32768); p.run = 2; p.tag = 0; const int cell = cellOf(L[R[i]]); if (cellOf(p) == cell) { for (size_t m = i; m <= best; m++) L[R[m]].run = 1; L.push_back(p); runs++; inRun += (long)(best - i + 1); } } }
        i = best + 1; } };
    for (int pass = 0; pass < 2; pass++) for (size_t i = 0; i < n0; i++) { if (seen[i] || (!pass && hasPrev[i]) || next[i] < 0) continue; vector<u32> R; for (int k = (int)i; k >= 0 && !seen[(size_t)k]; k = next[(size_t)k]) { seen[(size_t)k] = 1; R.push_back((u32)k); } if (R.size() > 1) run(R); }
    /* the file: { mark, a, c, base, sets, places, tags }, the sets { part, run, tagged, how many }, the eight columns (each what it is more than the one before it, its low bytes, then its high ones), the tags as four */
    double base = 1e9; for (auto& p : L) base = std::min(base, p.y); base = floor(base); std::stable_sort(L.begin(), L.end(), [](const Place& a, const Place& b) { if (a.part != b.part) return a.part < b.part; if (a.run != b.run) return a.run < b.run; const int c = cellOf(a), d = cellOf(b); if (c != d) return c < d; return a.q[3] != b.q[3] ? a.q[3] < b.q[3] : a.x < b.x; });
    struct Set { u16 part; u8 run, tagged; u32 n; }; vector<Set> Q; vector<u32> tags; for (auto& p : L) { const double y = (p.y - base) * 160; if (y >= 65535.5) die(file + ": more than 409 m high"); p.q[0] = (u16)std::min(65535l, lround(p.x * 160)); p.q[1] = (u16)lround(y); p.q[2] = (u16)std::min(65535l, lround(p.z * 160)); if (Q.empty() || Q.back().part != p.part || Q.back().run != p.run) Q.push_back({(u16)p.part, p.run, (u8)(p.tag != 0), 0}); Q.back().n++; if (Q.back().tagged != (p.tag != 0)) die(file + ": some of a part tagged, some not"); if (p.tag) tags.push_back(p.tag - 1); }
    struct { u32 mark; i32 a, c; float base; u32 sets, places, tags; } H = {0x31545250 /* PRT1 */, s.first, s.second, (float)base, (u32)Q.size(), (u32)L.size(), (u32)tags.size()}; string o((const char*)&H, sizeof H); o.append((const char*)Q.data(), Q.size() * sizeof(Set)); for (int c = 0; c < 8; c++) { string lo, hi; u16 last = 0; for (auto& p : L) { const u16 v = p.q[c], d = (u16)(v - last), w = (u16)(d << 1 ^ (u16)((i16)d >> 15)); last = v; lo += (char)(w & 255); hi += (char)(w >> 8); } o += lo + hi; } for (int k = 0; k < 4; k++) { for (u32 t : tags) { o += (char)(t >> (k * 8) & 255); } }
    bytes += save(to + "/p/" + file + ".gz", o); places += (long)n0; }
  FILE* f = fopen((to + "/p/names.txt").c_str(), "w"); if (!f) die(to + ": cannot be written"); for (auto& n : names) fprintf(f, "%s\n", n.c_str()); fclose(f); printf("%zu squares, %ld places (%ld of them in %ld runs), %.2f MB; the sets apart %.2f MB\n", S.size(), places, inRun, runs, bytes / 1e6, was / 1e6); return 0;
}
int main(int n, char** v) {
  vector<string> a(v + 1, v + n); if (a.size() >= 4 && a[0] == "library") return library(a[1], a[2], vector<string>(a.begin() + 3, a.end())); if (a.size() >= 3 && a[0] == "squares") { vector<string> s; std::set<std::pair<int, int>> only; bool o = false; for (size_t i = 2; i < a.size(); i++) { if (a[i] == "--only") { o = true; continue; } if (!o) { s.push_back(a[i]); continue; } int x, z; if (sscanf(a[i].c_str(), "%d,%d", &x, &z) != 2) die(a[i] + ": not a square"); only.insert({x, z}); } if (o && only.empty()) die("--only what?"); return squaresOf(a[1], s, only); }
  fprintf(stderr, "usage: parts library <out.gz> <looks.txt> <set>... | parts squares <folder> <set>... [--only a,c ...]\n"); return 2;
}

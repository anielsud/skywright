// The city's own footprints outside the detailed square, added to city.bin after what is there (tools/realworld/city_more.py builds and runs this; the format:
// city.py bake_city, whose rules these are: what is left out, tall, kinds, dates, the order in a tile).
//   citymore IN OUT GROUND lat0 lon0 north R_EARTH page.json ...
// IN, OUT: city.bin unzipped / zipped or not, and written unzipped. What IN holds keeps its words and their places: a building's looks come from its place.
// New ones go by the same 1 km tiles, counted on past the square (below 0, from nx on), each such tile's words after the last old one. Tiles past the
// square already in IN are left out and made again, so it can be run on its own answer.
// GROUND: the bare ground measured from the air (NOAA 2017, 1.25 m, cm; the road pipeline's samp/in/ground.bin): lowest and highest at a building's corners, as city.py's.
#include <zlib.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <stdexcept>
#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <vector>
using namespace std;
struct V2 { double x, z; }; using Pts = vector<V2>;
struct Map { const char* p = 0; size_t n = 0; Map(const string& f) { int d = open(f.c_str(), O_RDONLY); struct stat s; if (d < 0 || fstat(d, &s)) throw runtime_error("no " + f); n = s.st_size; p = (const char*)mmap(0, n, PROT_READ, MAP_PRIVATE, d, 0); close(d); if (p == MAP_FAILED) throw runtime_error("can't read " + f); } };
static double shoelace(const Pts& P) { double a = 0; for (size_t i = 0; i < P.size(); i++) { const V2 &p = P[i], &q = P[(i + 1) % P.size()]; a += p.x * q.z - q.x * p.z; } return a / 2; }
static bool inside(const Pts& P, V2 p) { bool c = false; for (size_t i = 0, j = P.size() - 1; i < P.size(); j = i++) { V2 a = P[i], b = P[j]; if ((a.z > p.z) != (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
static V2 mean(const Pts& P) { V2 s{0, 0}; for (V2 p : P) { s.x += p.x; s.z += p.z; } return {s.x / P.size(), s.z / P.size()}; }

static void round2(Pts& P) { for (V2& p : P) p = {nearbyint(p.x * 100) / 100, nearbyint(p.z * 100) / 100}; } // (city.py keeps centimetres)

struct Ground { // (the reader: plan/draw/city.cpp recordAt)
  Map m; const int16_t* h; map<pair<int, int>, long> at;
  Ground(const string& f) : m(f) { const int64_t* g = (const int64_t*)m.p; if (g[1] != 1600) throw runtime_error("ground tiles of another size"); h = (const int16_t*)(m.p + 65536); for (int i = 0; i < g[0]; i++) at[{(int)g[2 + 3 * i], (int)g[3 + 3 * i]}] = g[4 + 3 * i] * 1600 * 1600; }
  double cell(long x, long z) const { auto t = at.find({(int)floor(x / 1600.0), (int)floor(z / 1600.0)}); if (t == at.end()) return NAN; const int16_t v = h[t->second + (z - t->first.second * 1600L) * 1600 + x - t->first.first * 1600L]; return v == -32768 ? NAN : v / 100.0; }
  double operator()(V2 p) const { const double c = p.x / 1.25 - 0.5, r = p.z / 1.25 - 0.5; const long a = (long)floor(c), b = (long)floor(r); const double u = c - a, v = r - b; return (cell(a, b) * (1 - u) + cell(a + 1, b) * u) * (1 - v) + (cell(a, b + 1) * (1 - u) + cell(a + 1, b + 1) * u) * v; }
  double nearest(V2 p, double most) const { for (double r = 2.5; r <= most; r += 2.5) { double s = 0; int n = 0; for (int k = 0; k < 24; k++) { const double y = (*this)({p.x + r * cos(k * M_PI / 12), p.z + r * sin(k * M_PI / 12)}); if (y == y) { s += y; n++; } } if (n) return s / n; } return NAN; }
};

struct Bld { long id; int kind, year, src; double h, area, g0 = 0, g1 = 0; bool tall; V2 mid; Pts P; vector<Pts> H; string name; };
struct Frame { double lat0, lon0, c, s, R, k; V2 operator()(double lon, double lat) const { const double rd = M_PI / 180, E = (lon - lon0) * rd * R * k, N = (lat - lat0) * rd * R; return {E * c - N * s, -(E * s + N * c)}; } };
struct Json { const char *p, *e; void ws() { while (p < e && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; } bool is(char c) { ws(); if (p < e && *p == c) { p++; return true; } return false; } void want(char c) { if (!is(c)) throw runtime_error(string("json: no ") + c); }
  string str() { want('"'); string s; while (p < e && *p != '"') { if (*p == '\\') s += *p++; s += *p++; } p++; return s; } double num() { ws(); char* q; double v = strtod(p, &q); if (q == p) throw runtime_error("json: no number"); p = q; return v; }
  void skip() { ws(); if (*p == '"') { str(); return; } if (*p == '{' || *p == '[') { int d = 0; do { ws(); if (*p == '"') { str(); continue; } if (*p == '{' || *p == '[') d++; else if (*p == '}' || *p == ']') d--; p++; } while (d); return; } while (p < e && *p != ',' && *p != '}' && *p != ']') p++; }
  string text() { ws(); if (*p == '"') return str(); const char* a = p; skip(); return string(a, p); } };
static double tenth(double v) { char b[40]; snprintf(b, sizeof b, "%.1f", v); return atof(b); } // (Python's round(v, 1))
struct Count { atomic<long> all{0}, kindOut{0}, none{0}, small{0}, air{0}; };
// in the game's own airport (bake.py AIRPORT_KEEP, 5 m round it)
static bool airport(const Pts& P) { static const double K[4][4] = {{-310, 155, -955, 955}, {-310, 475, -955, 325}, {-230, 30, 930, 1235}, {-230, 30, -1120, -930}}; for (auto& k : K) for (V2 p : P) if (p.x > k[0] - 5 && p.x < k[1] + 5 && p.z > k[2] - 5 && p.z < k[3] + 5) return true; return false; }
static void readPage(const string& f, int src, const Frame& at, vector<Bld>& out, Count& N) {
  Map m(f); Json j{m.p, m.p + m.n}; j.want('['); if (j.is(']')) return;
  do { j.want('{'); vector<vector<Pts>> G; string fc = "2100", roof, year, name; long id = -1;
    if (!j.is('}')) { do { const string k = j.str(); j.want(':'); if (k == "the_geom") { j.ws(); if (*j.p != '{') { j.skip(); continue; } j.want('{'); bool multi = true; do { const string q = j.str(); j.want(':'); if (q == "type") multi = j.str() == "MultiPolygon"; else if (q == "coordinates" && multi) { j.want('['); if (!j.is(']')) { do { j.want('['); G.emplace_back(); do { j.want('['); G.back().emplace_back(); do { j.want('['); const double lon = j.num(); j.want(','); const double lat = j.num(); while (j.is(',')) j.num(); j.want(']'); G.back().back().push_back(at(lon, lat)); } while (j.is(',')); j.want(']'); } while (j.is(',')); j.want(']'); } while (j.is(',')); j.want(']'); } } else j.skip(); } while (j.is(',')); j.want('}'); if (!multi) G.clear(); }
        else { const string v = j.text(); if (k == "feature_code") fc = v; else if (k == "height_roof") roof = v; else if (k == "construction_year") year = v; else if (k == "name") name = v; else if (k == "objectid") id = atol(v.c_str()); } } while (j.is(',')); j.want('}'); }
    N.all++; if (fc == "2110" || fc == "1001" || fc == "1005" || fc == "1003") { N.kindOut++; continue; } if (G.empty()) { N.none++; continue; }
    size_t b = 0; for (size_t i = 1; i < G.size(); i++) if (G[i][0].size() > G[b][0].size()) b = i; vector<Pts>& R = G[b]; if (R[0].size() < 4) { N.none++; continue; }
    Bld B; B.P = R[0]; if (airport(B.P)) { N.air++; continue; } B.P.pop_back(); const double a = shoelace(B.P); if (fabs(a) < 8) { N.small++; continue; } if (a < 0) reverse(B.P.begin(), B.P.end());
    if (B.P.size() > 4000) { N.none++; continue; } B.area = fabs(a); B.id = id; B.src = src; B.kind = fc == "5110" ? 2 : fc == "1002" ? 4 : 7; const double h = atof(roof.c_str()) * 0.3048; B.h = h > 1 ? tenth(h) : -1; if (B.h > 600) B.h = -1;
    char* q; const string y = year.substr(0, 4); const long v = strtol(y.c_str(), &q, 10); B.year = y.empty() || *q ? -1 : (int)v; B.tall = B.h >= 20 || (B.area >= 2500 && B.h >= 10); B.name = name; round2(B.P); B.mid = mean(B.P);
    for (size_t i = 1; i < R.size() && i <= 8; i++) { R[i].pop_back(); round2(R[i]); if (R[i].size() >= 3) B.H.push_back(R[i]); } out.push_back(std::move(B)); } while (j.is(',')); }

struct City { string head; vector<char> raw; const uint16_t* U; size_t words; double x0, z0, T, q; int nx, nz; struct Tile { int i, j; long off; int tall, low; }; vector<Tile> t; vector<string> names; };
static City readCity(const string& f) {
  City C; gzFile g = gzopen(f.c_str(), "rb"); if (!g) throw runtime_error("no " + f); gzbuffer(g, 1 << 20); for (size_t n = 0;;) { C.raw.resize(n + (1 << 24)); const int k = gzread(g, &C.raw[n], 1 << 24); if (k < 0) throw runtime_error("broken: " + f); n += k; if (!k) { C.raw.resize(n); break; } } gzclose(g);
  if (memcmp(C.raw.data(), "SKC1", 4)) throw runtime_error("not a city file"); uint32_t hl; memcpy(&hl, &C.raw[4], 4); C.head = string(&C.raw[8], hl); C.U = (const uint16_t*)(&C.raw[8] + hl); C.words = (C.raw.size() - 8 - hl) / 2; Json j{C.head.data(), C.head.data() + hl}; j.want('{');
  do { const string k = j.str(); j.want(':'); if (k == "names") { j.want('['); if (!j.is(']')) { do C.names.push_back(j.str()); while (j.is(',')); j.want(']'); } } else if (k == "tiles") { j.want('['); do { j.want('['); double v[5]; for (int i = 0; i < 5; i++) { if (i) j.want(','); v[i] = j.num(); } j.want(']'); C.t.push_back({(int)v[0], (int)v[1], (long)v[2], (int)v[3], (int)v[4]}); } while (j.is(',')); j.want(']'); } else { const double v = j.num(); if (k == "x0") C.x0 = v; else if (k == "z0") C.z0 = v; else if (k == "tile") C.T = v; else if (k == "q") C.q = v; else if (k == "nx") C.nx = v; else if (k == "nz") C.nz = v; } } while (j.is(',')); return C; }
struct Old { Pts P; uint64_t key; V2 mid; double area; bool part; };
static uint64_t mix(uint64_t h, int64_t v) { h ^= (uint64_t)v + 0x9E3779B97F4A7C15ull + (h << 6) + (h >> 2); return h * 0xff51afd7ed558ccdull; }
// a record without its ground and its name: what a building is known by when its old and new records are held together
static uint64_t keyOf(const uint16_t* r, size_t n) { uint64_t h = n; for (size_t k = 0; k < n; k++) if (k != 4 && k != 5 && k != 9) h = mix(h, r[k]); return h; }

int main(int argc, char** argv) try {
  if (argc < 9) throw runtime_error("citymore IN OUT GROUND lat0 lon0 north R_EARTH page.json ...");
  const double lat0 = atof(argv[4]), lon0 = atof(argv[5]), th = atof(argv[6]) * M_PI / 180, RE = atof(argv[7]); const Frame at{lat0, lon0, cos(th), sin(th), RE, cos(lat0 * M_PI / 180)};
  City C = readCity(argv[1]); size_t keep = 0; long end = C.words; while (keep < C.t.size() && C.t[keep].i >= 0 && C.t[keep].j >= 0 && C.t[keep].i < C.nx && C.t[keep].j < C.nz) keep++; for (size_t k = keep; k < C.t.size(); k++) if (C.t[k].i >= 0 && C.t[k].j >= 0 && C.t[k].i < C.nx && C.t[k].j < C.nz) throw runtime_error("an inner tile after an outer one"); if (keep < C.t.size()) end = C.t[keep].off;
  const int NT = 4, np = argc - 8; vector<vector<Bld>> pages(np); Count N; { atomic<int> next{0}; vector<thread> W; atomic<bool> bad{false}; for (int t = 0; t < NT; t++) W.emplace_back([&] { for (int i; (i = next++) < np;) try { readPage(argv[8 + i], i, at, pages[i], N); } catch (exception& e) { fprintf(stderr, "%s: %s\n", argv[8 + i], e.what()); bad = true; } }); for (auto& w : W) w.join(); if (bad) return 1; }
  printf("read %ld footprints: left out %ld by kind, %ld with no outline, %ld under 8 m2, %ld at the airport\n", N.all.load(), N.kindOut.load(), N.none.load(), N.small.load(), N.air.load());
  // ---- the old records: their outlines, and what each is known by
  vector<Old> old; for (size_t k = 0; k < keep; k++) { auto& t = C.t[k]; const V2 c{C.x0 + (t.i + 0.5) * C.T, C.z0 + (t.j + 0.5) * C.T}; long o = t.off; for (int r = 0; r < t.tall + t.low; r++) { const int n = C.U[o] & 4095, nh = C.U[o] >> 12; Old q; int x = 0, z = 0; for (int v = 0; v < n; v++) { x += (int16_t)C.U[o + 10 + 2 * v]; z += (int16_t)C.U[o + 11 + 2 * v]; q.P.push_back({c.x + x / C.q, c.z + z / C.q}); } long e = o + 10 + 2 * n; for (int v = 0; v < nh; v++) e += 1 + 2 * C.U[e]; q.key = mix(keyOf(C.U + o, e - o), k); q.mid = mean(q.P); q.area = fabs(shoelace(q.P)); q.part = C.U[o + 1] & 1; old.push_back(std::move(q)); o = e; } if (k + 1 < keep ? o != C.t[k + 1].off : o != end) throw runtime_error("a tile's records don't end where the next one's begin"); }
  unordered_map<uint64_t, int> known; for (auto& q : old) if (!q.part) known[q.key]++;
  const double CELL = 50; auto cellOf = [&](double x, double z) { return (int64_t)(floor(x / CELL) + 100000) * 1000000 + (int64_t)(floor(z / CELL) + 100000); }; auto over = [&](const Pts& P, auto f) { double a = 1e18, b = -1e18, c = 1e18, d = -1e18; for (V2 p : P) { a = min(a, p.x); b = max(b, p.x); c = min(c, p.z); d = max(d, p.z); } for (double x = floor(a / CELL); x <= floor(b / CELL); x++) for (double z = floor(c / CELL); z <= floor(d / CELL); z++) f(cellOf((x + 0.5) * CELL, (z + 0.5) * CELL)); };
  unordered_map<int64_t, vector<int>> oldAt, newAt; for (size_t i = 0; i < old.size(); i++) over(old[i].P, [&](int64_t k) { oldAt[k].push_back(i); });
  // does an old record stand where b does: one its middle is in, or ones (a building's parts) over half of it
  auto stands = [&](const Bld& b) { double cover = 0; bool dup = false; unordered_set<int> seen; over(b.P, [&](int64_t k) { auto o = oldAt.find(k); if (o != oldAt.end()) for (int i : o->second) if (seen.insert(i).second && inside(b.P, old[i].mid)) cover += old[i].area; }); auto o = oldAt.find(cellOf(b.mid.x, b.mid.z)); if (o != oldAt.end()) for (int i : o->second) if (inside(old[i].P, b.mid) && old[i].area > 0.5 * b.area) dup = true; return dup || cover > 0.5 * b.area; };
  // ---- the new ones: each once, and none that stands where one does
  vector<Bld*> L; unordered_set<long> ids; long twice = 0, in = 0, inSame = 0, inMore = 0, inPart = 0; auto tileOf = [&](V2 p) { return pair<int, int>{(int)floor((p.x - C.x0) / C.T), (int)floor((p.z - C.z0) / C.T)}; };
  auto record = [&](const Bld& b, pair<int, int> t, int nm, vector<uint16_t>& w) { const V2 c{C.x0 + (t.first + 0.5) * C.T, C.z0 + (t.second + 0.5) * C.T}; auto put = [&](double v) { w.push_back((uint16_t)(int16_t)(long)v); }; auto pts = [&](const Pts& P) { long x = 0, z = 0; for (V2 p : P) { const long a = nearbyint((p.x - c.x) * C.q), d = nearbyint((p.z - c.z) * C.q); put(clamp(a - x, -32768L, 32767L)); put(clamp(d - z, -32768L, 32767L)); x = a; z = d; } };
    int fl = b.tall ? 2 : 0; if (b.year >= 0) { int d = 1; for (int y : {1900, 1930, 1950, 1970, 1990, 2010}) d += b.year >= y; fl |= d << 8; } w.push_back(b.P.size() | b.H.size() << 12); w.push_back(fl); put(nearbyint((b.h > 0 ? b.h : -1) * 4)); put(0); put(nearbyint(b.g0 * 4)); w.push_back((uint16_t)min(65535.0, nearbyint((b.g1 - b.g0) * 4))); w.push_back(b.kind); put(-4); w.push_back(0); w.push_back(nm); pts(b.P); for (auto& h : b.H) { w.push_back(h.size()); pts(h); } };
  { map<pair<int, int>, int> num; for (size_t k = 0; k < keep; k++) num[{C.t[k].i, C.t[k].j}] = k; vector<uint16_t> w;
    for (auto& P : pages) for (auto& b : P) { if (!ids.insert(b.id).second) { twice++; continue; } const auto t = tileOf(b.mid); if (t.first < 0 || t.second < 0 || t.first >= C.nx || t.second >= C.nz) { L.push_back(&b); continue; } in++; auto n = num.find(t); if (n == num.end()) { inMore++; continue; } w.clear(); record(b, t, 0, w); if (known.count(mix(keyOf(w.data(), w.size()), n->second))) inSame++; else if (stands(b)) inPart++; else printf("  in the square and not in the file: %ld at %.0f, %.0f, %.0f m2\n", b.id, b.mid.x, b.mid.z, b.area); } }
  printf("in the square already: %ld, of them %ld the same as an old record word for word but the ground, %ld where old records stand (its parts, for most), %ld in a tile it hasn't got; %ld with an objectid read before\n", in, inSame, inPart, inMore, twice);
  long dupOld = 0, dupNew = 0; { vector<Bld*> K; for (Bld* b : L) { bool dup = false; if (stands(*b)) { dupOld++; printf("  stands on an old one: %ld at %.0f, %.0f\n", b->id, b->mid.x, b->mid.z); continue; }
      auto& c = newAt[cellOf(b->mid.x, b->mid.z)]; for (int i : c) { const Bld& a = *K[i]; if (hypot(a.mid.x - b->mid.x, a.mid.z - b->mid.z) < 1 && fabs(a.area - b->area) < 0.05 * a.area) dup = true; } if (dup) { dupNew++; continue; } c.push_back(K.size()); K.push_back(b); } L.swap(K); }
  // ---- the ground under each
  Ground G(argv[3]); atomic<long> far{0}, none{0}, some{0}; { atomic<size_t> next{0}; vector<thread> W; for (int t = 0; t < NT; t++) W.emplace_back([&] { for (size_t a; (a = next.fetch_add(512)) < L.size();) for (size_t i = a; i < min(a + 512, L.size()); i++) { Bld& b = *L[i]; double lo = 1e9, hi = -1e9; int miss = 0; for (V2 p : b.P) { const double y = G(p); if (y != y) { miss++; continue; } lo = min(lo, y); hi = max(hi, y); } if (hi < lo) { const double y = G.nearest(b.mid, 300); if (y == y) far++; else none++; lo = hi = y == y ? y : 0; } else if (miss) some++; b.g0 = lo; b.g1 = hi; } }); for (auto& w : W) w.join(); }
  // ---- their tiles, after the old ones
  map<pair<int, int>, vector<Bld*>> T; for (Bld* b : L) T[tileOf(b->mid)].push_back(b); vector<uint16_t> w; C.t.resize(keep); long nT = 0, nL = 0; map<int, long> bySrc; double top = 0;
  for (auto& [t, B] : T) { stable_sort(B.begin(), B.end(), [](const Bld* a, const Bld* b) { return a->tall != b->tall ? a->tall : a->tall ? a->h > b->h : a->area > b->area; }); const long o = end + w.size(); int n = 0; for (Bld* b : B) { int nm = 0; if (b->name.size() && b->h >= 150) { auto i = find(C.names.begin(), C.names.end(), b->name); nm = i - C.names.begin() + 1; if (i == C.names.end()) C.names.push_back(b->name); } record(*b, t, nm, w); n += b->tall; bySrc[b->src]++; top = max(top, b->h); } C.t.push_back({t.first, t.second, o, n, (int)B.size() - n}); nT += n; nL += B.size() - n; }
  if (end + w.size() > 0xffffffffull) throw runtime_error("too many words");
  string h = "{\"v\":1"; char s[160]; snprintf(s, sizeof s, ",\"tile\":%g,\"x0\":%g,\"z0\":%g,\"nx\":%d,\"nz\":%d,\"q\":%g,\"names\":[", C.T, C.x0, C.z0, C.nx, C.nz, C.q); h += s; for (size_t i = 0; i < C.names.size(); i++) h += (i ? ",\"" : "\"") + C.names[i] + "\""; h += "],\"tiles\":["; for (size_t i = 0; i < C.t.size(); i++) { auto& t = C.t[i]; snprintf(s, sizeof s, "%s[%d,%d,%ld,%d,%d]", i ? "," : "", t.i, t.j, t.off, t.tall, t.low); h += s; } h += "]}"; while (h.size() % 4) h += ' ';
  FILE* f = fopen(argv[2], "wb"); if (!f) throw runtime_error("can't write"); const uint32_t hl = h.size(); fwrite("SKC1", 1, 4, f); fwrite(&hl, 4, 1, f); fwrite(h.data(), 1, hl, f); fwrite(C.U, 2, end, f); fwrite(w.data(), 2, w.size(), f); if (fclose(f)) throw runtime_error("not written whole");
  long more = 0; for (auto& [i, n] : bySrc) if (strstr(argv[8 + i], "nycbf_more")) more += n; map<int, int> kinds; long noH = 0; for (Bld* b : L) { kinds[b->kind]++; noH += b->h < 0; }
  printf("added %ld buildings in %zu tiles: %ld from nycbf, %ld from nycbf_more; %ld tall, %ld low, %ld without a height, highest %.1f m; %d garages, %d tanks; %ld left out as old ones' doubles, %ld as doubles of each other\n", nT + nL, T.size(), nT + nL - more, more, nT, nL, noH, top, kinds[2], kinds[4], dupOld, dupNew);
  printf("ground: %ld with some corners off the record, %ld all (the nearest ground within 300 m), %ld none within 300 m (0)\nbuildings %zu -> %zu, words %ld -> %ld\n", some.load(), far.load(), none.load(), old.size(), old.size() + L.size(), end, end + (long)w.size());
} catch (exception& e) { fprintf(stderr, "citymore: %s\n", e.what()); return 1; }

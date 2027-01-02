/* The ground's squares as the game reads them (kern/squares.h `packed`), from the files the road pipeline's baker writes (tools/proto/plan/bake_ground.cpp write_pack: two whole
   meshes a square, near and far, each corner with its kind). Here near and far become one set of points: the far file has the far ones' and the far triangles, the near file only the points
   the far one hasn't and the near triangles. Every far point is a near one; what isn't is said.

     tools/bake/squares.sh <folder> [--low-sea]      builds this and runs it: <folder>/n and <folder>/f are read, converted, opened again by the game's own code and compared, and
                                                     only when every square is right are the two folders replaced. A folder that is converted already is refused
     squares <folder> [--low-sea] [--to <folder>] [--jobs 4]      --to: written there (n/ and f/), <folder> left as it is

   --low-sea: a bake with no water of its own (its index is written without --water): ground a few cm over the sea is the sea.
   --country: a place that is no city, its water the place's own over ground that goes on under it (squares.h BED): no ground is a lot, none is the sea for being low.
   A square over 655 m from its lowest point to its highest has every height even (the baker sees to that, and says so in its meshes' first number, bit 30: steps of 2 cm): it is stored in steps of 2 cm (squares.h TALL).
   --own FOLDER: squares of a city, converted already, to each of which something is added: FOLDER/<a>_<c>.own (tag old-roads, layout_cut.mjs --round). Written to --to, beside what is there; <folder> itself stays as it is.
   What is worked out here and not in the game: which open ground is a built block's (lots), the order the triangles are drawn in, which points are straight over another. */
#include "../../kern/squares.h"
#include "../../kern/fmath.h"
#include "meshoptimizer.h"
#include <set>
#include <algorithm>
#include <array>
#include <cstdio>
#include <cstdlib>
#include <dirent.h>
#include <string>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <unordered_map>
#include <vector>
#include <zlib.h>
namespace placed { static void forget() {} }
extern "C" double p_clock() { return 0; }
using std::string; using std::vector; typedef vector<u8> Bytes;
static void die(const string& s) { fprintf(stderr, "%s\n", s.c_str()); exit(1); }
static Bytes unpacked(const string& f) { gzFile g = gzopen(f.c_str(), "rb"); if (!g) die(f + ": cannot be read"); Bytes o; u8 t[1 << 16]; int n; while ((n = gzread(g, t, sizeof t)) > 0) o.insert(o.end(), t, t + n); if (n < 0) die(f + ": not a whole packed file"); gzclose(g); return o; }
static Bytes packedUp(const Bytes& b) { z_stream z{}; deflateInit2(&z, 9, Z_DEFLATED, 31, 9, Z_DEFAULT_STRATEGY); Bytes t(deflateBound(&z, b.size())); z.next_in = (Bytef*)b.data(); z.avail_in = (uInt)b.size(); z.next_out = t.data(); z.avail_out = (uInt)t.size(); deflate(&z, Z_FINISH); t.resize(z.total_out); deflateEnd(&z); return t; }

// ---- as the baker writes a square: four groups, a length before each: the surface's mesh, the kerbs' runs, the painted lines, the structures' mesh
struct Corner { u16 x, y, z, k; };
struct P3 { i32 x, y, z; bool operator==(const P3& o) const { return x == o.x && y == o.y && z == o.z; } }; // (cm in the square; y over the sea)
static u64 keyOf(const P3& p) { return (u64)p.x << 40 | (u64)(u32)(p.y + (1 << 21)) << 17 | (u64)p.z; }
struct Face3 { P3 p[3]; u8 part, look; };
struct Square { vector<Face3> T; vector<vector<P3>> kerbs; Bytes lines; bool any = false; i32 up = 1; };

// Which ground is grass and which is a lot: the bake says only `ground`. What is mostly enclosed by sidewalks is a block, and looks as its land cover has it (paved between
// buildings, green in a park); what lies among roads alone is verge, median or open land: never paved. A bake that draws no sidewalks gives only its shape to go by: a
// piece as wide as a block (WIDE m, twice its area by its edge along roads) is one, or one the square's own edge cuts off a block; a narrower one lies between roads. -> a flag a corner. (Gravel, sand and pavers are
// kinds of their own, drawn as they are)
static const double WIDE = 26;
static int water; static bool plain; // (whose the water is: squares.h HAS_WATER ...; a place that is no city: no ground of it a lot)
static u8* lots(const Corner* v, u32 rv, const u32* ix, u32 nt) {
  using namespace squares;
  if (plain) return azero<u8>(rv + 1); u8* is = azero<u8>(rv + 1); i32* up = anew<i32>(rv + 1); for (u32 k = 0; k < rv; k++) up[k] = (i32)k; auto root = [&](i32 k) { while (up[k] != k) k = up[k] = up[up[k]]; return k; };
  u32 cap = 16; while (cap < rv * 2 + 2) cap *= 2; u32* at = azero<u32>(cap); u8* by = azero<u8>(rv + 1); i32* spot = anew<i32>(rv + 1); // (by: what else is at a corner's place, 1 a walk, 2 a road or its kerb)
  for (u32 k = 0; k < rv; k++) { const u32 key = (u32)v[k].x * 2654435761u ^ (u32)v[k].z * 2246822519u; u32 h = (key ^ key >> 15) & (cap - 1); for (; at[h]; h = (h + 1) & (cap - 1)) if (const Corner& o = v[at[h] - 1]; o.x == v[k].x && o.z == v[k].z) break; if (!at[h]) at[h] = k + 1; spot[k] = (i32)at[h] - 1; const int q = v[k].k; by[spot[k]] |= q == WALK || q == PAVERS ? 1 : q == ROAD || q == KERB || q == SIDE || q == STONE ? 2 : 0; }
  for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 1; e < 3; e++) { const i32 a = root((i32)i[0]), b = root((i32)i[e]); if (a != b) up[a] = b; }
  u32 room_ = 16; while (room_ < nt * 6 + 2) room_ *= 2; u64* edge = azero<u64>(room_); auto slot = [&](u64 e) { u32 h = (u32)((e ^ e >> 29) * 0x9E3779B97F4A7C15ull >> 32) & (room_ - 1); while (edge[h] && edge[h] != e) h = (h + 1) & (room_ - 1); return h; }; auto way = [&](u32 a, u32 b) { return (u64)(spot[a] + 1) << 32 | (u32)(spot[b] + 1); }; // (every side of a piece's triangles, from-to: one whose other way round is there too lies inside it)
  for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 0; e < 3; e++) { const u64 w = way(i[e], i[(e + 1) % 3]); edge[slot(w)] = w; }
  float *len = azero<float>(rv * 2 + 2), *cut = azero<float>(rv + 1); for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 0; e < 3; e++) { const u32 a = i[e], b = i[(e + 1) % 3]; if (edge[slot(way(b, a))]) continue; const int both = by[spot[a]] & by[spot[b]]; if ((v[a].x == v[b].x && (v[a].x == 0 || v[a].x == 40000)) || (v[a].z == v[b].z && (v[a].z == 0 || v[a].z == 40000))) cut[root((i32)a)] += (float)hyp2((double)v[a].x - v[b].x, (double)v[a].z - v[b].z); if (both) len[root((i32)a) * 2 + (both & 1 ? 0 : 1)] += (float)hyp2((double)v[a].x - v[b].x, (double)v[a].z - v[b].z); }
  float* area = azero<float>(rv + 1); double walks = 0, roads = 0; for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) area[root((i32)i[0])] += (float)(ab(((double)v[i[1]].x - v[i[0]].x) * ((double)v[i[2]].z - v[i[0]].z) - ((double)v[i[1]].z - v[i[0]].z) * ((double)v[i[2]].x - v[i[0]].x)) / 2);
  for (u32 k = 0; k < rv; k++) { walks += len[k * 2]; roads += len[k * 2 + 1]; } const bool drawn = walks > roads * .2;
  for (u32 k = 0; k < rv; k++) if (v[k].k == GROUND) { const i32 r = root((i32)k); const float* l = len + r * 2; is[k] = drawn ? l[0] > l[1] * .7f && l[0] > 0 : cut[r] > .3f * (l[0] + l[1]) || area[r] * 2 > WIDE * 100 * (l[0] + l[1]); } return is;
}
static Square read(const string& f, bool lowSea) {
  using namespace squares; const Bytes b = unpacked(f); Square S; const u8* g[4]; u32 gn[4], o = 0; if (b.size() >= 4) { u32 m; memcpy(&m, b.data(), 4); if (m == PACKED || m == PACKED + 1) die(f + ": converted already"); }
  for (int k = 0; k < 4; k++) { if (b.size() - o < 4) die(f + ": cut short"); memcpy(gn + k, b.data() + o, 4); o += 4; if (gn[k] > b.size() - o) die(f + ": cut short"); g[k] = b.data() + o; o += gn[k]; }
  vector<Corner> v; vector<u32> I; vector<i32> base, step; size_t first = 0; i32 low = 0;
  for (const int k : {0, 3}) {
    if (gn[k] < 20) continue; i32 h[5]; memcpy(h, g[k], 20); const i32 up = h[0] >> 30 & 1 ? 2 : 1; h[0] &= ~(1 << 30); if (h[0] <= 0) continue; if (up == 2 && !plain) die(f + ": heights in steps of 2 cm are for --country"); S.up = up > S.up ? up : S.up; if ((u64)20 + (u32)h[3] + (u32)h[4] > gn[k]) die(f + ": cut short"); const size_t at = v.size(), t = I.size(); v.resize(at + h[0]); I.resize(t + h[1]);
    if (meshopt_decodeVertexBuffer(v.data() + at, h[0], 8, g[k] + 20, h[3]) || meshopt_decodeIndexBuffer(I.data() + t, h[1], 4, g[k] + 20 + h[3], h[4])) die(f + ": its corners or triangles are broken"); for (size_t q = t; q < I.size(); q++) I[q] += (u32)at;
    base.resize(v.size(), h[2]); step.resize(v.size(), up); if (!k) { first = v.size(); low = h[2]; } }
  for (const Corner& c : v) if (c.k >= NKIND) die(f + ": a kind this game has no line for (" + std::to_string(c.k) + ")"); areset(); const u8* lot = lots(v.data(), (u32)v.size(), I.data(), (u32)I.size() / 3); auto place = [&](u32 i) { return P3{v[i].x, v[i].y * step[i] + base[i], v[i].z}; };
  for (size_t t = 0; t < I.size(); t += 3) { Face3 F; const int k = v[I[t]].k; bool low_ = true; for (int e = 0; e < 3; e++) { if (v[I[t + e]].k != k) die(f + ": a triangle of two kinds"); F.p[e] = place(I[t + e]); low_ = low_ && F.p[e].y <= SEA_CM; }
    F.part = k == WATER || (k == GROUND && lowSea && low_) ? P_SEA : k == GROUND ? P_SOFT : (KINDS[k].flags & FLAT) || k == KERB ? P_HARD : P_BUILT; F.look = k == GROUND && F.part == P_SOFT && lot[I[t]] ? LOT : (u8)k; S.T.push_back(F); }
  Bits L[2]; const int n = lists(g[1], gn[1], L, 2); if (n != 0 && n != 2) die(f + ": its kerbs are broken"); (void)low;
  if (n) { i64 at = 0; while (L[0].more()) { const u32 m = L[0].u() + 2; vector<P3> r; for (u32 j = 0; j < m; j++) { at += L[1].s(); if (at < 0 || at >= (i64)first) die(f + ": its kerbs are broken"); r.push_back(place((u32)at)); } S.kerbs.push_back(r); } }
  S.lines.assign(g[2], g[2] + gn[2]); S.any = !S.T.empty(); return S;
}

static void var(Bytes& b, u32 v) { while (v > 127) { b.push_back((u8)(v | 128)); v >>= 7; } b.push_back((u8)v); }
static void svar(Bytes& b, i32 v) { var(b, v < 0 ? (u32)(-(i64)v) * 2 - 1 : (u32)v * 2); }
// ---- a city's square as it is, packed, to which something is added (--own): its triangles, kerbs and painted lines as they were
static void again(const string& nf, const string& ff, Square* S) {
  using namespace squares; areset(); const Bytes f = unpacked(ff), n = unpacked(nf); vector<V> P; for (const int second : {0, 1}) { const Bytes& b = second ? n : f; const string& name = second ? nf : ff; Packed H; if (b.size() < sizeof H) die(name + ": cut short"); memcpy(&H, b.data(), sizeof H); if (H.mark != PACKED + second || H.had != P.size() || (H.low & 3) != (u32)water || (!plain && H.low & TALL)) die(name + (plain ? ": not a square of a place that is no city" : ": not a city's square")); const i32 up = H.low & TALL ? 2 : 1; S[second ? 0 : 1].up = up;
    P.resize(H.had + H.np + 1); vector<u32> I(H.ni + 3); const Group* G; const u8* at[NB]; if (!unpack(b.data(), (u32)b.size(), H, G, at, P.data(), I.data())) die(name + ": " + SAID[err]); P.resize(H.had + H.np); Square& Q = S[second ? 0 : 1]; auto place = [&](u32 i) { return P3{P[i].x, P[i].y * up + H.base, P[i].z}; };
    u32 o = 0; for (u32 g = 0; g < H.ng; g++) for (u32 e = o + G[g].n; o < e; o += 3) Q.T.push_back({{place(I[o]), place(I[o + 1]), place(I[o + 2])}, (u8)(G[g].what >> 8), (u8)(G[g].what & 255)}); Bits L[2]; const int k = lists(at[B_KERBS], H.bytes[B_KERBS], L, 2); if (k != 0 && k != 2) die(name + ": its kerbs are broken"); i64 q = 0;
    if (k) while (L[0].more()) { const u32 m = L[0].u() + 2; vector<P3> r; for (u32 j = 0; j < m; j++) { q += L[1].s(); if (q < 0 || q >= (i64)P.size()) die(name + ": its kerbs are broken"); r.push_back(place((u32)q)); } Q.kerbs.push_back(r); } Q.lines.assign(at[B_LINES], at[B_LINES] + H.bytes[B_LINES]); Q.any = true; }
}
// painted lines after those a square has (squares.h lay reads them: four lists: how many points and is it yellow, its width; x, y, z, each from the one before, from 0 again where the colour changes)
static void lined(const string& file, Bytes& b, const i32* q, const i32* e, i32 X, i32 Z) {
  using namespace squares; i32 n = *q++; Bytes o[4]; u32 was = 0; i64 at[3] = {}; if (!b.empty()) { Bits L[4]; if (lists(b.data(), (u32)b.size(), L, 4) != 4) die(file + ": the square's own lines are not a city's"); for (int k = 0; k < 4; k++) o[k].assign(L[k].p, L[k].e); while (L[0].more()) { const u32 u = L[0].u(); L[0].u(); if ((u & 1) != was) { at[0] = at[1] = at[2] = 0; was = u & 1; } for (u32 j = 0; j < (u >> 1) + 2; j++) for (int k = 0; k < 3; k++) at[k] += L[k + 1].s(); } }
  for (; n > 0; n--) { if (e - q < 3 || q[0] < 2 || e - q < 3 + (i64)q[0] * 3) die(file + ": cut short"); const i32 m = q[0]; const u32 yel = q[1] != 0; var(o[0], (u32)(m - 2) * 2 + yel); var(o[0], (u32)q[2]); q += 3; if (yel != was) { at[0] = at[1] = at[2] = 0; was = yel; } for (i32 j = 0; j < m; j++, q += 3) { const i32 p[3] = {q[0] - X, q[1], q[2] - Z}; for (int k = 0; k < 3; k++) { svar(o[k + 1], (i32)(p[k] - at[k])); at[k] = p[k]; } } } if (q != e) die(file + ": not as it was written");
  b.clear(); if (o[0].empty()) return; for (const Bytes& l : o) { const u32 z = (u32)l.size(); b.insert(b.end(), (const u8*)&z, (const u8*)&z + 4); b.insert(b.end(), l.begin(), l.end()); }
}
// (what layout_cut.mjs --round wrote for it: how many triangles near, how many far, then x y z of each corner, cm of the world, and its kind; how many painted lines, then of each how many points, is it yellow, its width, x y z of each)
static void addTo(const string& file, int a, int c, Square* S) {
  using namespace squares; FILE* u = fopen(file.c_str(), "rb"); if (!u) die(file + ": not there"); vector<i32> d; i32 t[4096]; size_t m; while ((m = fread(t, 4, 4096, u)) > 0) d.insert(d.end(), t, t + m); fclose(u); if (d.size() < 3 || d.size() < 3 + ((size_t)d[0] + d[1]) * 10) die(file + ": cut short"); const i32* q = d.data() + 2;
  for (int k = 0; k < 2; k++) for (i32 i = 0; i < d[k]; i++, q += 10) { Face3 F; if (q[9] < 1 || q[9] >= NKIND || q[9] == WATER) die(file + ": a kind that is not added"); for (int e = 0; e < 3; e++) F.p[e] = {q[e * 3] - a * SIDE_CM, q[e * 3 + 1], q[e * 3 + 2] - c * SIDE_CM}; F.look = (u8)q[9]; F.part = (KINDS[q[9]].flags & FLAT) || q[9] == KERB ? P_HARD : P_BUILT; if (F.p[0] == F.p[1] || F.p[1] == F.p[2] || F.p[0] == F.p[2]) continue; S[k].T.push_back(F); }
  lined(file, S[0].lines, q, d.data() + d.size(), a * SIDE_CM, c * SIDE_CM);
}

// ---- as the game reads it
struct Points { std::unordered_map<u64, u32> at; vector<P3> p; };
static u32 hashOf(const Bytes& b) { u64 h = 1469598103934665603ull; for (u8 c : b) h = (h ^ c) * 1099511628211ull; const u32 r = (u32)(h ^ h >> 32); return r ? r : 1; }
// S's triangles over the points there are (Q: part 1's, or none) and its own, which are added
static Bytes write(const Square& S, Points& Q, i32 base, i32 up, bool second, u32 id, bool lowSea) {
  using namespace squares; const u32 had = (u32)Q.p.size(); std::array<vector<u32>, (int)NPART * (int)NLOOK> G; vector<P3>& P = Q.p;
  for (const Face3& F : S.T) for (const P3& p : F.p) { const auto r = Q.at.emplace(keyOf(p), (u32)P.size()); if (r.second) P.push_back(p); G[F.part * NLOOK + F.look].push_back(r.first->second); }
  Packed H = {}; H.mark = PACKED + second; H.id = id; H.base = base; H.had = had; H.low = (u32)water | (up == 2 ? TALL : 0); vector<u32> I, heads; for (size_t g = 0; g < G.size(); g++) if (!G[g].empty()) { vector<u32> s(G[g].size()); meshopt_optimizeVertexCacheStrip(s.data(), G[g].data(), s.size(), P.size()); I.insert(I.end(), s.begin(), s.end()); heads.push_back((u32)(g / NLOOK) << 8 | (u32)(g % NLOOK)); heads.push_back((u32)s.size()); }
  // its own points in the order they are first used
  vector<u32> to(P.size(), ~0u); vector<P3> own; for (u32& i : I) { if (i < had) continue; if (to[i] == ~0u) { to[i] = had + (u32)own.size(); own.push_back(P[i]); } i = to[i]; } P.resize(had); P.insert(P.end(), own.begin(), own.end()); for (u32 i = had; i < P.size(); i++) Q.at[keyOf(P[i])] = i;
  // those straight over (or under) one before them: which, and how much higher
  vector<Corner> K; Bytes over((own.size() + 7) / 8), back, step; { std::unordered_map<u64, u32> last; i32 farAt = 0; for (u32 i = 0; i < P.size(); i++) { const u64 k = (u64)P[i].x << 32 | (u32)P[i].z; const auto f = last.find(k); if (i >= had) { const u32 q = i - had; if (P[i].y < base || P[i].y - base > 65535 * up || (P[i].y - base) % up || (u32)P[i].x > SIDE_CM || (u32)P[i].z > SIDE_CM) die("a point outside its square"); if (f != last.end()) { over[q >> 3] |= 1 << (q & 7); if (f->second >= had) var(back, (i - f->second) * 2); else { const i32 d = (i32)f->second - farAt; farAt = (i32)f->second; var(back, (d < 0 ? (u32)-d * 2 - 1 : (u32)d * 2) * 2 + 1); } svar(step, (P[i].y - P[f->second].y) / up); H.nover++; } else K.push_back({(u16)P[i].x, (u16)((P[i].y - base) / up), (u16)P[i].z, 0}); } last[k] = i; } }
  Bytes vb(meshopt_encodeVertexBufferBound(K.size(), 8)); vb.resize(K.empty() ? 0 : meshopt_encodeVertexBuffer(vb.data(), vb.size(), K.data(), K.size(), 8));
  // the triangles, their points numbered by first use, so that new ones come in a row; and of those the ones that are part 1's, and which
  vector<u32> seq, re(P.size(), ~0u), N(I.size()); for (size_t i = 0; i < I.size(); i++) { if (re[I[i]] == ~0u) { re[I[i]] = (u32)seq.size(); seq.push_back(I[i]); } N[i] = re[I[i]]; } Bytes ib(meshopt_encodeIndexBufferBound(N.size(), seq.size())); ib.resize(N.empty() ? 0 : meshopt_encodeIndexBuffer(ib.data(), ib.size(), N.data(), N.size()));
  Bytes ref; if (second) { ref.resize((seq.size() + 7) / 8); i32 was = 0; Bytes r; for (size_t i = 0; i < seq.size(); i++) if (seq[i] < had) { ref[i >> 3] |= 1 << (i & 7); svar(r, (i32)seq[i] - was); was = (i32)seq[i]; } ref.insert(ref.end(), r.begin(), r.end()); }
  Bytes kh, kx; { i32 was = 0; for (const auto& r : S.kerbs) { var(kh, (u32)r.size() - 2); for (const P3& p : r) { const auto f = Q.at.find(keyOf(p)); if (f == Q.at.end()) die("a kerb along a point no triangle has"); svar(kx, (i32)f->second - was); was = (i32)f->second; } } }
  auto len = [](Bytes& o, u32 n) { o.insert(o.end(), (u8*)&n, (u8*)&n + 4); }; auto add = [](Bytes& o, const Bytes& b) { o.insert(o.end(), b.begin(), b.end()); }; Bytes kerb; if (!S.kerbs.empty()) { len(kerb, (u32)kh.size()); add(kerb, kh); len(kerb, (u32)kx.size()); add(kerb, kx); } Bytes ob = over; add(ob, back); add(ob, step); if (!H.nover) ob.clear();
  H.np = (u32)own.size(); H.ni = (u32)I.size(); H.nseq = (u32)seq.size(); H.ng = (u32)heads.size() / 2; H.bytes[B_POINTS] = (u32)vb.size(); H.bytes[B_OVER] = (u32)ob.size(); H.bytes[B_TRIS] = (u32)ib.size(); H.bytes[B_REFS] = (u32)ref.size(); H.bytes[B_KERBS] = (u32)kerb.size(); H.bytes[B_LINES] = (u32)S.lines.size();
  Bytes o((u8*)&H, (u8*)&H + sizeof H); o.insert(o.end(), (u8*)heads.data(), (u8*)(heads.data() + heads.size())); for (const Bytes* b : std::initializer_list<const Bytes*>{&vb, &ob, &ib, &ref, &kerb, &S.lines}) add(o, *b); return o;
}

// ---- opened again by the game's code, and compared with what was read: the same triangles by place, kind and look, in any order, each part's in its part
typedef std::array<i32, 11> Row11;
static Row11 rowOf(P3 a, P3 b, P3 c, int part, int look) { while (std::make_tuple(b.x, b.y, b.z) < std::make_tuple(a.x, a.y, a.z) || std::make_tuple(c.x, c.y, c.z) < std::make_tuple(a.x, a.y, a.z)) { const P3 t = a; a = b; b = c; c = t; } return {a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, part, look}; }
static bool same(const squares::Head& h, bool far, const Square& S) {
  using namespace squares; const Tris L = trisOf(h, far); const u8* b = (const u8*)&h; const V* v = (const V*)(b + h.pos); const i8* n = (const i8*)(b + h.nrm); vector<Row11> A, B; for (const Face3& F : S.T) A.push_back(rowOf(F.p[0], F.p[1], F.p[2], F.part, F.look));
  for (int p = 0; p < NPART; p++) for (i32 t = L.part[p]; t < L.part[p + 1]; t++) { P3 q[3]; int look = -1; for (int e = 0; e < 3; e++) { const u32 i = h.wide ? ((const u32*)(b + h.ix))[(L.from + t) * 3 + e] : ((const u16*)(b + h.ix))[(L.from + t) * 3 + e]; if (i >= (u32)h.nv) return false; q[e] = {v[i].x, v[i].y * h.up + h.y0, v[i].z}; const int l = n[i * 4 + 3]; if ((look >= 0 && l != look) || v[i].k != (l == LOT ? GROUND : l)) return false; look = l; } B.push_back(rowOf(q[0], q[1], q[2], p, look)); }
  std::sort(A.begin(), A.end()); std::sort(B.begin(), B.end()); return A == B;
}

struct Tally { double was[2], now[2], points[2], n, odd, tall; };
static string added; // (--own: the folder of what is added)
static void one(const string& from, const string& to, const string& name, bool lowSea, Tally& T) {
  using namespace squares; int a, c; sscanf(name.c_str(), "%d_%d", &a, &c); const string file = "/" + name; Square S[2]; if (added.empty()) { S[0] = read(from + "/n" + file, lowSea); S[1] = read(from + "/f" + file, lowSea); } else { again(from + "/n" + file, from + "/f" + file, S); addTo(added + "/" + name.substr(0, name.size() - 3) + ".own", a, c, S); } i32 base = 1 << 30; for (const Square& s : S) for (const Face3& F : s.T) for (const P3& p : F.p) base = p.y < base ? p.y : base; if (base == 1 << 30) base = 0; const i32 up = S[0].up > S[1].up ? S[0].up : S[1].up; T.tall += up == 2;
  { std::unordered_map<u64, char> near; for (const Face3& F : S[0].T) for (const P3& p : F.p) near[keyOf(p)] = 1; std::unordered_map<u64, char> odd; for (const Face3& F : S[1].T) for (const P3& p : F.p) if (!near.count(keyOf(p))) odd[keyOf(p)] = 1; T.odd += (double)odd.size(); }
  Points Q; Bytes f = write(S[1], Q, base, up, false, 0, lowSea); const u32 id = hashOf(f); memcpy(f.data() + 4, &id, 4); T.points[1] += (double)Q.p.size(); const Bytes n = write(S[0], Q, base, up, true, id, lowSea); T.points[0] += (double)Q.p.size();
  areset(); const Head* F = open(f.data(), (u32)f.size(), a, c, 1, water); if (!F || !same(*F, false, S[1])) die(name + ": the far one does not open as it was"); const Head* N = open(n.data(), (u32)n.size(), a, c, 0, water, F); if (!N || !same(*N, false, S[0]) || !same(*N, true, S[1])) die(name + ": the near one does not open as it was");
  const Bytes* o[2] = {&n, &f}; for (int k = 0; k < 2; k++) { const Bytes z = packedUp(*o[k]); const string p = to + (k ? "/f" : "/n") + file; FILE* u = fopen(p.c_str(), "wb"); if (!u || fwrite(z.data(), 1, z.size(), u) != z.size() || fclose(u)) die(p + ": cannot be written"); struct stat st; stat((from + (k ? "/f" : "/n") + file).c_str(), &st); T.was[k] += (double)st.st_size; T.now[k] += (double)z.size(); } T.n++;
}
// --looks FILE: what lies on the ground at every 2 m of every square, for tools/bake/lots.py: i32 squares, then of each a, c (i32) and 200 rows of 200 bytes: 0 nothing, 1 open land, 2 a block's ground, 3 a road, walk or kerb, 4 water; with --decks (lamps.py) 5 a road up on a bridge or piers, and sand, gravel and rail beds are open land
static void looksOf(const string& from, const vector<string>& L, const string& to, bool decks) {
  using namespace squares; FILE* u = fopen(to.c_str(), "wb"); if (!u) die(to + ": cannot be written"); i32 n = (i32)L.size(); fwrite(&n, 4, 1, u); constexpr int N = 200; const double k = N / (double)SIDE_CM; vector<u8> R(N * N);
  for (const string& name : L) {
    Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S); std::fill(R.begin(), R.end(), 0); i32 at[2]; sscanf(name.c_str(), "%d_%d", at, at + 1);
    for (const Face3& F : S[0].T) { const u8 v = F.part == P_SEA ? 4 : F.part == P_SOFT ? (F.look == LOT ? 2 : 1) : F.part == P_HARD ? (decks && (F.look == SAND || F.look == GRAVEL || F.look == BALLAST) ? 1 : 3) : decks && F.part == P_BUILT && F.look == DECK ? 5 : 0; if (!v) continue; double x[3], z[3]; for (int e = 0; e < 3; e++) { x[e] = F.p[e].x * k; z[e] = F.p[e].z * k; } const double area = (x[1] - x[0]) * (z[2] - z[0]) - (z[1] - z[0]) * (x[2] - x[0]); if (area == 0) continue;
      const int i0 = (int)std::max(0., floor(std::min({x[0], x[1], x[2]}))), i1 = (int)std::min(N - 1., ceil(std::max({x[0], x[1], x[2]}))), j0 = (int)std::max(0., floor(std::min({z[0], z[1], z[2]}))), j1 = (int)std::min(N - 1., ceil(std::max({z[0], z[1], z[2]})));
      for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const double X = i + .5, Z = j + .5; bool in = true; for (int e = 0; e < 3 && in; e++) { const int f = (e + 1) % 3; in = ((x[f] - x[e]) * (Z - z[e]) - (z[f] - z[e]) * (X - x[e])) * (area > 0 ? 1 : -1) >= 0; } if (in && v > R[(size_t)(j * N + i)]) R[(size_t)(j * N + i)] = v; } }
    fwrite(at, 4, 2, u); fwrite(R.data(), 1, R.size(), u); }
  if (fclose(u)) die(to + ": cannot be written");
}
// a changed square written to `to`, near and far, after it has been opened again by the game's code and compared
static void put(const string& to, const string& name, const i32* at, Square (&S)[2]) {
  using namespace squares; i32 base = 1 << 30; for (const Square& s : S) for (const Face3& F : s.T) for (const P3& p : F.p) base = p.y < base ? p.y : base; const i32 up = std::max(S[0].up, S[1].up); Points Q; Bytes f = write(S[1], Q, base, up, false, 0, false); const u32 id = hashOf(f); memcpy(f.data() + 4, &id, 4); const Bytes m = write(S[0], Q, base, up, true, id, false);
  areset(); const Head* F = open(f.data(), (u32)f.size(), at[0], at[1], 1, water); if (!F || !same(*F, false, S[1])) die(name + ": the far one does not open as it was"); const Head* H = open(m.data(), (u32)m.size(), at[0], at[1], 0, water, F); if (!H || !same(*H, false, S[0]) || !same(*H, true, S[1])) die(name + ": the near one does not open as it was");
  const Bytes* o[2] = {&m, &f}; for (int k = 0; k < 2; k++) { const Bytes z = packedUp(*o[k]); const string p = to + (k ? "/f/" : "/n/") + name; FILE* w = fopen(p.c_str(), "wb"); if (!w || fwrite(z.data(), 1, z.size(), w) != z.size() || fclose(w)) die(p + ": cannot be written"); }
}
// --lots MASK (with --to): the open land inside car parks becomes a block's ground, so that it is paved as the land cover says. MASK: as --looks writes it, 1 in a car park (lots.py --mask). What was green beside one in the same triangle keeps
// its lawn by the land cover (lots.py --cover). Only the squares that change are written
static int lotted(const string& from, const string& to, const string& mask) {
  using namespace squares; FILE* u = fopen(mask.c_str(), "rb"); i32 n = 0; if (!u || fread(&n, 4, 1, u) != 1) die(mask + ": not there"); constexpr int N = 200; vector<u8> R(N * N); int wrote = 0; mkdir((to + "/n").c_str(), 0755); mkdir((to + "/f").c_str(), 0755);
  for (i32 q = 0; q < n; q++) {
    i32 at[2]; if (fread(at, 4, 2, u) != 2 || fread(R.data(), 1, R.size(), u) != R.size()) die(mask + ": cut short"); const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S); int did = 0;
    for (Square& s : S) for (Face3& F : s.T) { if (F.part != P_SOFT || F.look != GROUND) continue; int in = 0, all = 0; constexpr int M = 12; for (int i = 0; i < M; i++) for (int j = 0; j < M - i; j++) { const double a = (i + 1 / 3.) / M, b = (j + 1 / 3.) / M, c = 1 - a - b, x = F.p[0].x * a + F.p[1].x * b + F.p[2].x * c, z = F.p[0].z * a + F.p[1].z * b + F.p[2].z * c; const int X = (int)(x / 200), Z = (int)(z / 200); all++; in += X >= 0 && Z >= 0 && X < N && Z < N && R[(size_t)(Z * N + X)]; }
      const double area = fabs(((double)F.p[1].x - F.p[0].x) * ((double)F.p[2].z - F.p[0].z) - ((double)F.p[1].z - F.p[0].z) * ((double)F.p[2].x - F.p[0].x)) / 2e4; if (in * 5 >= all || area * in / all > 60) { F.look = LOT; did++; } }
    if (!did) continue; wrote++; put(to, name, at, S); }
  fclose(u); return wrote;
}
// --soft FILE --of LIST: the open land's triangles (part P_SOFT, ground or a block's) of the squares in LIST (i32 pairs a, c), for tools/bake/lotpave.py: of each square, near then far: i32 how many, then of each its number and its three corners (10 i32, cm)
static vector<std::array<i32, 2>> listOf(const string& f) { FILE* u = fopen(f.c_str(), "rb"); if (!u) die(f + ": not there"); vector<std::array<i32, 2>> L; std::array<i32, 2> at; while (fread(at.data(), 4, 2, u) == 2) L.push_back(at); fclose(u); return L; }
static bool soft(const Face3& F) { return F.part == squares::P_SOFT && (F.look == squares::GROUND || F.look == squares::LOT); }
static bool hard(const Face3& F) { return F.look == squares::ROAD || F.look == squares::KERB || F.look == squares::WHITE || F.look == squares::YELLOW; }
// (--hard FILE: in the same form the roads' and their kerbs', for tools/bake/stoops.mjs: the near squares' only, and nothing of the far ones)
static void softOf(const string& from, const string& list, const string& to, bool (*is)(const Face3&) = soft) {
  FILE* u = fopen(to.c_str(), "wb"); if (!u) die(to + ": cannot be written"); for (const auto& at : listOf(list)) { const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S);
    for (const Square& s : S) { vector<i32> o = {0}; for (size_t k = 0; k < s.T.size() && (is == soft || &s == S); k++) if (is(s.T[k])) { o[0]++; o.push_back((i32)k); for (const P3& p : s.T[k].p) { o.push_back(p.x); o.push_back(p.y); o.push_back(p.z); } } fwrite(o.data(), 4, o.size(), u); } }
  if (fclose(u)) die(to + ": cannot be written");
}
// --cut FILE --of LIST --to FOLDER: those triangles in pieces, some of them tarmac (lotpave.py) or sidewalk (shopwalk.py): of each square, near then far: i32 how many triangles, then of each its number, how many pieces, and of each piece 1 tarmac, 2 sidewalk or 0 as it was, and its
// corners' x, z (cm). A corner's height is the triangle's there: along an edge by that edge alone, so that both its sides agree
static i32 heightOn(const Face3& F, i32 x, i32 z) {
  for (const P3& p : F.p) if (p.x == x && p.z == z) return p.y;
  for (int e = 0; e < 3; e++) { const P3 *a = &F.p[e], *b = &F.p[(e + 1) % 3]; if (std::make_tuple(b->x, b->z) < std::make_tuple(a->x, a->z)) std::swap(a, b); const double dx = b->x - a->x, dz = b->z - a->z, l = hypot(dx, dz); if (l > 0 && fabs((x - a->x) * dz - (z - a->z) * dx) / l < 1) return (i32)lround(a->y + (b->y - a->y) * ((x - a->x) * dx + (z - a->z) * dz) / (l * l)); }
  const P3 &A = F.p[0], &B = F.p[1], &C = F.p[2]; const double bx = B.x - A.x, bz = B.z - A.z, cx = C.x - A.x, cz = C.z - A.z, d = bx * cz - bz * cx, u = ((x - A.x) * cz - (z - A.z) * cx) / d, v = (bx * (z - A.z) - bz * (x - A.x)) / d; return (i32)lround(A.y + u * (B.y - A.y) + v * (C.y - A.y));
}
static int cutUp(const string& from, const string& list, const string& file, const string& to) {
  FILE* u = fopen(file.c_str(), "rb"); if (!u) die(file + ": not there"); auto num = [&] { i32 v; if (fread(&v, 4, 1, u) != 1) die(file + ": cut short"); return v; }; int wrote = 0; mkdir((to + "/n").c_str(), 0755); mkdir((to + "/f").c_str(), 0755);
  for (const auto& at : listOf(list)) { const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S); int did = 0;
    for (Square& s : S) { const size_t was = s.T.size(); vector<char> gone(was); for (i32 n = num(); n > 0; n--) { const i32 k = num(); if (k < 0 || (size_t)k >= was || !soft(s.T[(size_t)k])) die(name + ": cut from other squares than these"); const Face3 F = s.T[(size_t)k]; gone[(size_t)k] = 1; did++;
        for (i32 m = num(); m > 0; m--) { Face3 G = F; if (const i32 as = num()) { G.part = squares::P_HARD; G.look = as == 2 ? squares::WALK : squares::ROAD; } for (P3& p : G.p) { p.x = num(); p.z = num(); p.y = heightOn(F, p.x, p.z); } s.T.push_back(G); } }
      vector<Face3> T; for (size_t k = 0; k < s.T.size(); k++) if (k >= was || !gone[k]) T.push_back(s.T[k]); s.T = T; }
    if (did) { wrote++; put(to, name, at.data(), S); } }
  if (fgetc(u) != EOF) die(file + ": more in it than the squares"); fclose(u); return wrote;
}
// --lay FILE --of LIST --to FOLDER: some of those triangles out and others in, with heights and kinds of their own (racetrack.py): of each square, near then far: i32 how many go, their numbers; how many come, of each whose part and look it has
// (a triangle's number, or -1: the kind that follows), its kind, x y z of its corners (cm in the square); then how many painted lines, as addTo has them (cm in the square, near only)
static int layIn(const string& from, const string& list, const string& file, const string& to) {
  using namespace squares; FILE* u = fopen(file.c_str(), "rb"); if (!u) die(file + ": not there"); auto num = [&] { i32 v; if (fread(&v, 4, 1, u) != 1) die(file + ": cut short"); return v; }; int wrote = 0; mkdir((to + "/n").c_str(), 0755); mkdir((to + "/f").c_str(), 0755);
  for (const auto& at : listOf(list)) { const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S);
    for (Square& s : S) { const size_t was = s.T.size(); vector<char> gone(was); for (i32 n = num(); n > 0; n--) { const i32 k = num(); if (k < 0 || (size_t)k >= was || !soft(s.T[(size_t)k])) die(name + ": made for other squares than these"); gone[(size_t)k] = 1; }
      vector<Face3> T; for (size_t k = 0; k < was; k++) if (!gone[k]) T.push_back(s.T[k]);
      for (i32 n = num(); n > 0; n--) { const i32 k = num(), kind = num(); Face3 F; if (k >= (i32)was || (k < 0 && (kind < 0 || kind >= NKIND || kind == WATER))) die(name + ": a kind that is not laid"); if (k >= 0) { F.part = s.T[(size_t)k].part; F.look = s.T[(size_t)k].look; } else { F.look = (u8)kind; F.part = kind == GROUND ? P_SOFT : (KINDS[kind].flags & FLAT) || kind == KERB ? P_HARD : P_BUILT; }
        for (P3& q : F.p) { q.x = num(); q.y = num(); q.z = num(); } if (!(F.p[0] == F.p[1] || F.p[1] == F.p[2] || F.p[0] == F.p[2])) T.push_back(F); } s.T = T; }
    vector<i32> L = {num()}; for (i32 n = L[0]; n > 0; n--) { const i32 m = num(); L.push_back(m); for (i32 j = 0; j < 2 + m * 3; j++) L.push_back(num()); } if (L[0]) lined(name, S[0].lines, L.data(), L.data() + L.size(), 0, 0);
    wrote++; put(to, name, at.data(), S); }
  if (fgetc(u) != EOF) die(file + ": more in it than the squares"); fclose(u); return wrote;
}
static// --tell FILE --of LIST: every triangle of those squares, for tools/realworld/rivers.py: of each, near then far: i32 how many, then of each its part, its look and its three corners (11 i32, cm). --redo FILE --of LIST --to FOLDER: the same
// back again, changed: the squares are made of those (their kerbs, painted lines and what their header says of their borders stay)
static void tellAll(const string& from, const string& list, const string& to) {
  FILE* u = fopen(to.c_str(), "wb"); if (!u) die(to + ": cannot be written"); for (const auto& at : listOf(list)) { const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); again(from + "/n/" + name, from + "/f/" + name, S);
    for (const Square& s : S) { vector<i32> o = {(i32)s.T.size()}; for (const Face3& F : s.T) { o.push_back(F.part); o.push_back(F.look); for (const P3& p : F.p) { o.push_back(p.x); o.push_back(p.y); o.push_back(p.z); } } fwrite(o.data(), 4, o.size(), u); } }
  if (fclose(u)) die(to + ": cannot be written");
}
static Bytes whole(const string& f) { FILE* u = fopen(f.c_str(), "rb"); if (!u) die(f + ": not there"); Bytes b; u8 t[1 << 16]; size_t n; while ((n = fread(t, 1, sizeof t, u)) > 0) b.insert(b.end(), t, t + n); fclose(u); return b; }
static bool kerbsStay = false, fresh = false; // (--kerbs; --new: squares that are in no folder yet, tools/realworld/new_squares.mjs: all of them is in the file)
// marks: of each square, its kerbs' runs and its painted lines made anew with its roads (tools/realworld/newroads.py): how many runs, of each how many points, and those; how many lines, of each how many points, is it yellow, its width, and those
// (i32, cm in the square); then its streets, as squares.h Ways has them: how many, of each how many points, half as wide (5 cm), and those (x, z). Its tracks stay as they are
static void marked(const string& name, FILE* m, Square& s) {
  using namespace squares; auto num = [&] { i32 v; if (fread(&v, 4, 1, m) != 1) die(name + ": its marks are cut short"); return v; }; s.kerbs.clear(); for (i32 n = num(); n > 0; n--) { vector<P3> r; for (i32 k = num(); k > 0; k--) { P3 p; p.x = num(); p.y = num(); p.z = num(); r.push_back(p); } s.kerbs.push_back(r); }
  Bytes five; i64 wx = 0, wz = 0, ox = 0, oz = 0; if (!s.lines.empty()) { Bits B[5]; if (lists(s.lines.data(), (u32)s.lines.size(), B, 5) == 5) while (B[4].more()) { const u32 n = B[4].u() + 2, w = B[4].u(); vector<i64> p; for (u32 j = 0; j < n; j++) { wx += B[4].s(); wz += B[4].s(); p.push_back(wx); p.push_back(wz); } if (!(w & 1)) continue; var(five, n - 2); var(five, w); for (size_t j = 0; j < p.size(); j += 2) { svar(five, (i32)(p[j] - ox)); svar(five, (i32)(p[j + 1] - oz)); ox = p[j]; oz = p[j + 1]; } } }
  vector<i32> L = {num()}; for (i32 n = L[0]; n > 0; n--) { const i32 k = num(); L.push_back(k); for (i32 j = 0; j < 2 + k * 3; j++) L.push_back(num()); } Bytes b; if (L[0]) lined(name, b, L.data(), L.data() + L.size(), 0, 0); if (b.empty()) b.assign(16, 0);
  for (i32 n = num(); n > 0; n--) { const i32 k = num(), w = num(); var(five, (u32)k - 2); var(five, (u32)w * 2); for (i32 j = 0; j < k; j++) { const i32 x = num(), z = num(); svar(five, (i32)(x - ox)); svar(five, (i32)(z - oz)); ox = x; oz = z; } }
  const u32 z = (u32)five.size(); b.insert(b.end(), (const u8*)&z, (const u8*)&z + 4); b.insert(b.end(), five.begin(), five.end()); s.lines = b;
}
static int redone(const string& from, const string& list, const string& file, const string& to, const string& marks) {
  FILE* mk = marks.empty() ? 0 : fopen(marks.c_str(), "rb"); if (!marks.empty() && !mk) die(marks + ": not there"); FILE* u = fopen(file.c_str(), "rb"); if (!u) die(file + ": not there"); auto num = [&] { i32 v; if (fread(&v, 4, 1, u) != 1) die(file + ": cut short"); return v; }; int wrote = 0; i64 was = 0, kept = 0; mkdir((to + "/n").c_str(), 0755); mkdir((to + "/f").c_str(), 0755);
  for (const auto& at : listOf(list)) { const string name = std::to_string(at[0]) + "_" + std::to_string(at[1]) + ".gz"; Square S[2]; areset(); if (fresh) S[0].any = S[1].any = true; else again(from + "/n/" + name, from + "/f/" + name, S); if (mk) marked(name, mk, S[0]);
    for (Square& s : S) { s.T.clear(); for (i32 n = num(); n > 0; n--) { Face3 F; const i32 part = num(), look = num(); if (part < 0 || part >= squares::NPART || look < 0 || look >= squares::NLOOK) die(name + ": a kind there is not"); F.part = (u8)part; F.look = (u8)look; for (P3& p : F.p) { p.x = num(); p.y = num(); p.z = num(); } s.T.push_back(F); }
      auto said = [](const P3& p) { return std::to_string(p.x) + " " + std::to_string(p.y) + " " + std::to_string(p.z); }; std::set<string> on; for (const Face3& F : s.T) if (kerbsStay || F.look == squares::KERB || F.look == squares::WALK) for (const P3& p : F.p) on.insert(said(p)); /* (a kerb's line stays only along a pavement; with --kerbs wherever its points are still there) */
      vector<vector<P3>> K; for (const auto& r : s.kerbs) { vector<P3> q; for (const P3& p : r) { was++; if (on.count(said(p))) { q.push_back(p); kept++; continue; } if (q.size() > 1) K.push_back(q); q.clear(); } if (q.size() > 1) K.push_back(q); } s.kerbs = K; }
    put(to, name, at.data(), S); wrote++; if (fresh) continue;
    for (const char* k : {"/n/", "/f/"}) { const Bytes was = whole(from + k + name); if (was.size() < 12 || !(was[3] & 4)) continue; const size_t len = 2 + was[10] + was[11] * 256; Bytes b = whole(to + k + name); b[3] |= 4; b.insert(b.begin() + 10, was.begin() + 10, was.begin() + 10 + (long)len); FILE* w = fopen((to + k + name).c_str(), "wb"); if (!w || fwrite(b.data(), 1, b.size(), w) != b.size() || fclose(w)) die(name + ": cannot be written"); } }
  if (fgetc(u) != EOF) die(file + ": more in it than the squares"); fclose(u); printf("%lld of %lld points of kerb lines kept\n", (long long)kept, (long long)was); return wrote;
}
static vector<string> ownIn(const string& d) { vector<string> L; DIR* q = opendir(d.c_str()); if (!q) die(d + ": not there"); while (dirent* e = readdir(q)) { int a, c, k = 0; if (sscanf(e->d_name, "%d_%d.own%n", &a, &c, &k) == 2 && k && !e->d_name[k]) L.push_back(std::to_string(a) + "_" + std::to_string(c) + ".gz"); } closedir(q); std::sort(L.begin(), L.end()); return L; }
static vector<string> filesIn(const string& d) { vector<string> L; DIR* q = opendir(d.c_str()); if (!q) die(d + ": not there"); while (dirent* e = readdir(q)) { int a, c, k = 0; if (sscanf(e->d_name, "%d_%d.gz%n", &a, &c, &k) == 2 && k && !e->d_name[k]) L.push_back(e->d_name); } closedir(q); std::sort(L.begin(), L.end()); return L; }
static void clearOut(const string& d) { if (DIR* q = opendir(d.c_str())) { while (dirent* e = readdir(q)) if (e->d_name[0] != '.') unlink((d + "/" + e->d_name).c_str()); closedir(q); rmdir(d.c_str()); } }
int main(int n, char** v) {
  string marks, from, to, looks, mask, of, softs, hards, cuts, lays, tells, redos; bool lowSea = false, decks = false; int jobs = 4; for (int i = 1; i < n; i++) { const string a = v[i]; if (a == "--low-sea") lowSea = true; else if (a == "--decks") decks = true; else if (a == "--country") plain = true; else if (a == "--kerbs") kerbsStay = true; else if (a == "--new") fresh = true; else if (a == "--own" && i + 1 < n) added = v[++i]; else if (a == "--to" && i + 1 < n) to = v[++i]; else if (a == "--lots" && i + 1 < n) mask = v[++i]; else if (a == "--looks" && i + 1 < n) looks = v[++i]; else if (a == "--of" && i + 1 < n) of = v[++i]; else if (a == "--soft" && i + 1 < n) softs = v[++i]; else if (a == "--hard" && i + 1 < n) hards = v[++i]; else if (a == "--cut" && i + 1 < n) cuts = v[++i]; else if (a == "--tell" && i + 1 < n) tells = v[++i]; else if (a == "--redo" && i + 1 < n) redos = v[++i]; else if (a == "--marks" && i + 1 < n) marks = v[++i]; else if (a == "--lay" && i + 1 < n) lays = v[++i]; else if (a == "--jobs" && i + 1 < n) jobs = atoi(v[++i]); else if (from.empty() && a[0] != '-') from = a; else from = "", i = n; } if (from.empty() || jobs < 1) { fprintf(stderr, "usage: squares <folder with n/ and f/> [--low-sea | --country | --own <folder>] [--to <folder>] [--jobs 4] | --looks <file> | --lots <mask> --to <folder> | --soft <file> --of <list> | --hard <file> --of <list> | --cut <file> --of <list> --to <folder> | --lay <file> --of <list> --to <folder> | [--country] --tell <file> --of <list> | [--country] [--kerbs] [--new] --redo <file> [--marks <file>] --of <list> --to <folder>\n"); return 2; }
  if (!tells.empty() || !redos.empty()) { if (of.empty() || (tells.empty() && to.empty())) die("--tell needs --of; --redo needs --of and --to"); water = plain ? squares::BED : squares::HAS_WATER; if (!tells.empty()) { tellAll(from, of, tells); return 0; } mkdir(to.c_str(), 0755); meshopt_encodeVertexVersion(0); meshopt_encodeIndexVersion(1); printf("%d squares written\n", redone(from, of, redos, to, marks)); return 0; }
  if (!looks.empty()) { water = squares::HAS_WATER; looksOf(from, filesIn(from + "/n"), looks, decks); return 0; }
  if (!hards.empty()) { if (of.empty()) die("--hard needs --of"); softOf(from, of, hards, hard); return 0; }
  if (!softs.empty() || !cuts.empty() || !lays.empty()) { if (of.empty() || (softs.empty() && to.empty())) die("--soft needs --of; --cut and --lay need --of and --to"); if (!softs.empty()) { softOf(from, of, softs); return 0; } water = squares::HAS_WATER; mkdir(to.c_str(), 0755); meshopt_encodeVertexVersion(0); meshopt_encodeIndexVersion(1); printf("%d squares changed\n", lays.empty() ? cutUp(from, of, cuts, to) : layIn(from, of, lays, to)); return 0; }
  if (!mask.empty()) { if (to.empty()) die("--lots needs --to"); water = squares::HAS_WATER; mkdir(to.c_str(), 0755); meshopt_encodeVertexVersion(0); meshopt_encodeIndexVersion(1); printf("%d squares changed\n", lotted(from, to, mask)); return 0; }
  if (lowSea && plain) die("--country has the place's water over its ground, not a low sea"); water = plain ? squares::BED : lowSea ? squares::LOW_SEA : squares::HAS_WATER; const bool more = !added.empty(); if (more && (to.empty() || lowSea || plain)) die("--own needs --to, and a city's squares"); const vector<string> L = more ? ownIn(added) : filesIn(from + "/n"); if (more && L.empty()) { printf("nothing to add\n"); return 0; } if (!more && L != filesIn(from + "/f")) die(from + ": near and far squares are not the same ones"); if (L.empty()) die(from + ": no squares"); const bool here = to.empty(); if (here) to = from + "/converted"; mkdir(to.c_str(), 0755); if (!more) { clearOut(to + "/n"); clearOut(to + "/f"); } mkdir((to + "/n").c_str(), 0755); mkdir((to + "/f").c_str(), 0755);
  meshopt_encodeVertexVersion(0); meshopt_encodeIndexVersion(1); /* (what kern/meshopt.h reads) */ int pipe_[2]; if (pipe(pipe_)) die("no pipe"); for (int j = 0; j < jobs; j++) if (!fork()) { Tally T = {}; for (size_t i = j; i < L.size(); i += jobs) one(from, to, L[i], lowSea, T); _exit(write(pipe_[1], &T, sizeof T) != sizeof T); } /* (a process each: the game's code has one memory a program) */
  bool bad = false; for (int j = 0; j < jobs; j++) { int s; wait(&s); bad |= s != 0; } if (bad) { if (!more) { clearOut(to + "/n"); clearOut(to + "/f"); } if (here) rmdir(to.c_str()); die("nothing converted"); } Tally A = {}; for (int j = 0; j < jobs; j++) { Tally T; if (::read(pipe_[0], &T, sizeof T) != sizeof T) die("no tally"); for (size_t k = 0; k < sizeof T / 8; k++) ((double*)&A)[k] += ((double*)&T)[k]; }
  if (here) for (const char* k : {"/n", "/f"}) { clearOut(from + k); if (rename((to + k).c_str(), (from + k).c_str())) die(from + k + ": cannot be put in place (it is in " + to + ")"); } if (here) rmdir(to.c_str());
  printf("%.0f squares, each opened again and the same: near %.1f -> %.1f MB, far %.1f -> %.1f MB; points a square: far %.0f, near %.0f with them; %.0f far points that no near one is; %.0f in steps of 2 cm\n", A.n, A.was[0] / 1e6, A.now[0] / 1e6, A.was[1] / 1e6, A.now[1] / 1e6, A.points[1] / A.n, A.points[0] / A.n, A.odd, A.tall); return 0;
}

/* A place's bare squares as their points: ground <folder of recipes, a_c each> <the squares' folder> <which> <of how many>: writes g/ and d/ there (ground.h, kern/points.h). Each file is opened again as the game will.
   ground edges <folder of recipes> <the squares' folder>: what a stored square is told of its borders (below) */
#include "ground.h"
#include <cstdio>
#include <cstdlib>
#include <dirent.h>
#include <string>
#include <algorithm>
using std::string;
[[noreturn]] static void die(const string& s) { fprintf(stderr, "ground: %s\n", s.c_str()); exit(1); }
static void save(const string& p, const ground::Bytes& b) { FILE* f = fopen(p.c_str(), "wb"); if (!f || fwrite(b.data(), 1, b.size(), f) != b.size() || fclose(f)) die(p + ": not written"); }
// (each of those recipes' squares that is stored: its near and its far file told the ground's normals along its borders (kern/bare.h leaned), in the header's own room for such things)
static std::vector<u8> all(const string& p) { FILE* f = fopen(p.c_str(), "rb"); if (!f) die(p + ": not there"); fseek(f, 0, SEEK_END); std::vector<u8> b(ftell(f)); rewind(f); if (fread(b.data(), 1, b.size(), f) != b.size()) die(p + ": cut short"); fclose(f); return b; }
static void edges(const string& in, const string& out, const string& name) {
  const std::vector<u8> r = all(in + "/" + name); std::vector<double> b(r.size() / 8 + 1); memcpy(b.data(), r.data(), r.size()); const bare::Recipe& R = *(const bare::Recipe*)b.data(); if (!bare::whole(R, (u32)r.size())) die(name + ": not a recipe"); areset(); ground::Bytes X; const auto two = [&](int v) { X.push_back((u8)v); X.push_back((u8)(v >> 8)); };
  for (int e = 0; e < 4; e++) { Vec<points::Side> S; ground::side(R, e, S); two(S.n); for (int k = 0; k < S.n; k++) { two(S.p[k].t); X.push_back((u8)S.p[k].n[0]); X.push_back((u8)S.p[k].n[1]); } }
  for (const char* l : {"/n/", "/f/"}) { const string p = out + l + name + ".gz"; std::vector<u8> z = all(p); if (z.size() < 18 || z[0] != 31 || z[1] != 139 || z[3]) die(p + ": not a plain packed file"); const u32 n = (u32)X.size(), a = n + 4; std::vector<u8> h(z.begin(), z.begin() + 10); h[3] = 4; for (u32 v : {a & 255, a >> 8, (u32)'S', (u32)'N', n & 255, n >> 8}) h.push_back((u8)v); h.insert(h.end(), X.begin(), X.end()); h.insert(h.end(), z.begin() + 10, z.end()); save(p, h); }
}
int main(int n, char** v) {
  if (n == 4 && string(v[1]) == "edges") { DIR* d = opendir(v[2]); int c = 0; if (d) while (dirent* e = readdir(d)) if (e->d_name[0] != '.') { edges(v[2], v[3], e->d_name); c++; } printf("%d squares told their borders' normals\n", c); return 0; }
  if (n != 5) die("ground <recipes> <squares> <which> <of>"); const string in = v[1], out = v[2]; const int which = atoi(v[3]), of = atoi(v[4]); std::vector<string> F; DIR* d = opendir(v[1]); if (!d) die(in + ": not there"); while (dirent* e = readdir(d)) if (e->d_name[0] != '.') F.push_back(e->d_name); closedir(d); std::sort(F.begin(), F.end());
  double size[2] = {}, pts[3] = {}; int c = 0; for (size_t k = which; k < F.size(); k += of) {
    FILE* f = fopen((in + "/" + F[k]).c_str(), "rb"); if (!f) die(F[k]); fseek(f, 0, SEEK_END); std::vector<double> b(ftell(f) / 8 + 1); const long m = ftell(f); rewind(f); if ((long)fread(b.data(), 1, m, f) != m) die(F[k] + ": cut short"); fclose(f); const bare::Recipe& R = *(const bare::Recipe*)b.data(); if (!bare::whole(R, (u32)m)) die(F[k] + ": not a recipe");
    ground::Made M = ground::made(R); if (M.near.empty()) die(F[k] + ": cannot be made"); ground::Bytes z = M.far; z.insert(z.end(), M.near.begin(), M.near.end());
    for (int q = 0; q < 6; q++) { const int far = q & 1, fine = q >> 1, want = M.n[far ? fine == 2 : fine ? 2 : 1]; /* (points.h open: File::fine) */ ((points::File*)z.data())->fine = fine; areset(); const squares::Head* h = points::open(z.data(), (u32)z.size(), R.a, R.c, far); if (!h || h->np != want) die(F[k] + ": not the same opened again"); double A = 0; const squares::V* V = (const squares::V*)((const u8*)h + h->pos); const u16* I = (const u16*)((const u8*)h + h->ix); if (!h->wide) for (int t = 0; t < h->nt; t++) A += squares::upOf(V[I[t * 3]], V[I[t * 3 + 1]], V[I[t * 3 + 2]]); if (!h->wide && A != 2. * squares::SIDE_CM * squares::SIDE_CM) die(F[k] + ": a hole"); }
    save(out + "/g/" + F[k] + ".bin", M.far); save(out + "/d/" + F[k] + ".bin", M.near); size[0] += M.far.size(); size[1] += M.near.size(); for (int s = 0; s < 3; s++) pts[s] += M.n[s]; c++;
  }
  if (c) printf("%d squares of bare ground as points: %.0f, %.0f, %.0f a square; %.2f + %.2f MB, %.2f bytes a point\n", c, pts[0] / c, pts[1] / c, pts[2] / c, size[0] / 1e6, size[1] / 1e6, (size[0] + size[1]) / pts[2]); return 0;
}

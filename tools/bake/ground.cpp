/* A place's bare squares as their points: ground <folder of recipes, a_c each> <the squares' folder> <which> <of how many>: writes g/ and d/ there (ground.h, kern/points.h). Each file is opened again as the game will. */
#include "ground.h"
#include <cstdio>
#include <cstdlib>
#include <dirent.h>
#include <string>
#include <algorithm>
using std::string;
[[noreturn]] static void die(const string& s) { fprintf(stderr, "ground: %s\n", s.c_str()); exit(1); }
static void save(const string& p, const ground::Bytes& b) { FILE* f = fopen(p.c_str(), "wb"); if (!f || fwrite(b.data(), 1, b.size(), f) != b.size() || fclose(f)) die(p + ": not written"); }
int main(int n, char** v) {
  if (n != 5) die("ground <recipes> <squares> <which> <of>"); const string in = v[1], out = v[2]; const int which = atoi(v[3]), of = atoi(v[4]); std::vector<string> F; DIR* d = opendir(v[1]); if (!d) die(in + ": not there"); while (dirent* e = readdir(d)) if (e->d_name[0] != '.') F.push_back(e->d_name); closedir(d); std::sort(F.begin(), F.end());
  double size[2] = {}, pts[3] = {}; int c = 0; for (size_t k = which; k < F.size(); k += of) {
    FILE* f = fopen((in + "/" + F[k]).c_str(), "rb"); if (!f) die(F[k]); fseek(f, 0, SEEK_END); std::vector<double> b(ftell(f) / 8 + 1); const long m = ftell(f); rewind(f); if ((long)fread(b.data(), 1, m, f) != m) die(F[k] + ": cut short"); fclose(f); const bare::Recipe& R = *(const bare::Recipe*)b.data(); if (!bare::whole(R, (u32)m)) die(F[k] + ": not a recipe");
    ground::Made M = ground::made(R); if (M.near.empty()) die(F[k] + ": cannot be made"); ground::Bytes z = M.far; z.insert(z.end(), M.near.begin(), M.near.end());
    for (int q = 0; q < 4; q++) { const int far = q & 1, fine = q >> 1, want = M.n[fine + 1 - far]; ((points::File*)z.data())->fine = fine; areset(); const squares::Head* h = points::open(z.data(), (u32)z.size(), R.a, R.c, far); if (!h || h->np != want) die(F[k] + ": not the same opened again"); double A = 0; const squares::V* V = (const squares::V*)((const u8*)h + h->pos); const u16* I = (const u16*)((const u8*)h + h->ix); if (!h->wide) for (int t = 0; t < h->nt; t++) A += squares::upOf(V[I[t * 3]], V[I[t * 3 + 1]], V[I[t * 3 + 2]]); if (!h->wide && A != 2. * squares::SIDE_CM * squares::SIDE_CM) die(F[k] + ": a hole"); }
    save(out + "/g/" + F[k] + ".bin", M.far); save(out + "/d/" + F[k] + ".bin", M.near); size[0] += M.far.size(); size[1] += M.near.size(); for (int s = 0; s < 3; s++) pts[s] += M.n[s]; c++;
  }
  if (c) printf("%d squares of bare ground as points: %.0f, %.0f, %.0f a square; %.2f + %.2f MB, %.2f bytes a point\n", c, pts[0] / c, pts[1] / c, pts[2] / c, size[0] / 1e6, size[1] / 1e6, (size[0] + size[1]) / pts[2]); return 0;
}

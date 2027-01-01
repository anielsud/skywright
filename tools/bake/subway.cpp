/* What lies round each subway entrance, for tools/bake/subway.py: the ground's kind and height on a grid, and the middle lines of the pavements. Reads the squares as the game does.
     subway <squares folder> <in> <out>     in: lines "x z"; out: for each, N x N of { i16 height in cm (over the sea; -32768 none), u8 kind, u8 0 }, a metre / PER apart about it, then i32 how many pavement
                                            pieces, each 5 floats: from x z, to x z, how wide (m)                                                             (built and run by subway.py) */
#include "../../kern/ways.h"
#include <cstdio>
#include <cstdlib>
#include <map>
#include <string>
#include <vector>
#include <zlib.h>
namespace placed { static void forget() {} }
extern "C" double p_clock() { return 0; }
/* (what is opened lies in the arena, which the next job uses again) */
template <class H> static H* kept(const H* h) { H* o = (H*)halloc(h->bytes); memcpy(o, h, h->bytes); return o; }
using std::string; static const int N = 201, PER = 4; // (50 m across)
static std::vector<u8> unpacked(const string& f) { std::vector<u8> o; gzFile g = gzopen(f.c_str(), "rb"); if (!g) return o; u8 t[1 << 16]; int n; while ((n = gzread(g, t, sizeof t)) > 0) o.insert(o.end(), t, t + n); gzclose(g); return o; }
int main(int argc, char** v) {
  if (argc != 4 && argc != 5) { fprintf(stderr, "usage: subway <squares folder> <in> <out> [heights | over]\n"); return 2; } const string dir = v[1]; static u8 is[400 * 400]; memset(is, 1, sizeof is); squares::index(-200, -200, 400, 400, is); /* (80 km each way) */ std::map<std::pair<int, int>, bool> in;
  auto need = [&](int a, int c) { if (in.count({a, c})) return; in[{a, c}] = true; if (!squares::slot(a, c)) { fprintf(stderr, "square %d %d: further out than this program's table\n", a, c); exit(1); } const string n = std::to_string(a) + "_" + std::to_string(c) + ".gz"; const auto f = unpacked(dir + "/f/" + n), q = unpacked(dir + "/n/" + n), t = unpacked(dir + "/t/" + n); if (f.empty()) return;
    areset(); squares::Head* F = squares::open(f.data(), (u32)f.size(), a, c, 1, 0); if (!F) { fprintf(stderr, "%s: %s\n", n.c_str(), squares::SAID[squares::err]); exit(1); } F = kept(F); areset(); squares::Head* Q = q.empty() ? 0 : squares::open(q.data(), (u32)q.size(), a, c, 0, 0, F); if (!Q && !q.empty()) { fprintf(stderr, "%s near: %s\n", n.c_str(), squares::SAID[squares::err]); exit(1); } squares::put(F); if (Q) squares::put(kept(Q));
    if (!t.empty()) { areset(); ways::Head* w = ways::open(t.data(), (u32)t.size(), a, c); if (!w) { fprintf(stderr, "%s: its ways: %d\n", n.c_str(), ways::err); exit(1); } squares::slot(a, c)->w = kept(w); } };
  FILE *I = fopen(v[2], "r"), *O = fopen(v[3], "wb"); if (!I || !O) return 1; double x, z; while (fscanf(I, "%lf %lf", &x, &z) == 2) {
    if (argc > 4 && v[4][0] == 'o') { double y; if (fscanf(I, "%lf", &y) != 1) return 1; need((int)fl(x / 400), (int)fl(z / 400)); double top = -INF; const squares::Head* h = squares::in(x, z); if (h) squares::faces(h, x, z, [&](const squares::Face& f) { if (f.up && f.kind != squares::LAMP) top = hi(top, f.y); }); const double r = squares::roof(x, z, y); const i16 o[2] = {(i16)(r < 320 ? jround(r * 100) : 32767), (i16)(top > -320 ? jround(top * 100) : -32768)}; fwrite(o, 2, 2, O); continue; }
    if (argc > 4) { const int A = (int)fl(x / 400), C = (int)fl(z / 400); need(A, C); squares::Face f; const bool ok = squares::sheet(x, z, f); struct { i16 h; u8 k, o; } r = {(i16)(ok ? jround(f.y * 100) : -32768), (u8)(ok ? f.kind : 255), 0}; fwrite(&r, 4, 1, O); continue; } /* (heights: the ground at the points alone) */
    for (int a = (int)fl((x - 40) / 400); a <= (int)fl((x + 40) / 400); a++) for (int c = (int)fl((z - 40) / 400); c <= (int)fl((z + 40) / 400); c++) need(a, c);
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { squares::Face f; const bool ok = squares::sheet(x + (i - N / 2) / (double)PER, z + (j - N / 2) / (double)PER, f); struct { i16 h; u8 k, o; } r = {(i16)(ok ? jround(f.y * 100) : -32768), (u8)(ok ? f.kind : 255), 0}; fwrite(&r, 4, 1, O); }
    std::vector<float> W; for (int a = (int)fl((x - 40) / 400); a <= (int)fl((x + 40) / 400); a++) for (int c = (int)fl((z - 40) / 400); c <= (int)fl((z + 40) / 400); c++) { const ways::Head* h = (const ways::Head*)squares::slot(a, c)->w; if (!h) continue;
      for (int k = 0; k < h->nw; k++) { const ways::Walk& w = h->wk(k); if (w.kind != 0) continue; const ways::P3* p = h->of<ways::P3>(h->pt) + w.at; for (int e = 0; e + 1 < w.n; e++) { const double ax = h->px(p[e]), az = h->pz(p[e]), bx = h->px(p[e + 1]), bz = h->pz(p[e + 1]), dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 > 0 ? clampd(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
          if (hyp2(ax + dx * t - x, az + dz * t - z) < 30) for (double q : {ax, az, bx, bz, (double)w.width}) W.push_back((float)q); } } }
    const i32 n = (i32)(W.size() / 5); fwrite(&n, 4, 1, O); fwrite(W.data(), 4, W.size(), O); }
  fclose(O); return 0;
}

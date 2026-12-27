// A place's photograph near the player, sharper than the whole one can be: tiles of it (assets/real/<id>/photo, tools/realworld/phototiles.py), each T m a side, in one picture that goes round and round over
// the ground: N x N of them, tile (i, j) at (i mod N, j mod N), so that nothing in it moves as the player does: a tile that is left behind makes room for the one N further on.
//   which     those round the camera, the nearest first, AT_ONCE at a time
//   shown     the box of the ground whose tiles are all in (sheets.h closeR, gfx/materials/squares_low.mat, which goes over into the whole photograph towards its edges). Its sides move, they don't jump,
//             and a tile is only written over once the box has left it
// The host brings the files, opens them and has the picture (the website: src/nearPhoto.js, the app: tools/native/app/closeHost.h). A frame of its:
//   npFrame(w, x, z, now)   what is shown: x0 z0 x1 z1, and 1 / the picture's side (m)
//   npPut(w)                a tile that has been opened and may go in now: where in the picture (-1: it isn't wanted any more), which it is; it counts as in. 0: none. Till there is none
//   npNext(w)               a tile to be got: npCame(w, i, j, whether it could be) once it is opened. 0: none. Till there is none
#pragma once
#include "json.h"
namespace nearphoto {
static constexpr int MOST = 8, AT_ONCE = 2; static constexpr double MOVE = 1500; // (tiles across; opened at a time; m a second the sides of what is shown move)
enum { NONE, THERE, LOST }; enum { FREE, BUSY, IN };
struct Tile { i32 i, j, at; };
struct Window {
  i32 N, i0, j0, ni, nj, oi, oj; bool on; double T, t, box[4]; Tile slot[MOST * MOST], going[AT_ONCE]; u8* is; // (is: the place's, ni x nj from (i0, j0))
  static int mod(int a, int n) { return ((a % n) + n) % n; }
  static int fl(double v) { const int k = (int)v; return k > v ? k - 1 : k; }
  static int ce(double v) { return -fl(-v); }
  static int near(double v) { return fl(v + 0.5); }
  u8 of(int i, int j) const { i -= i0; j -= j0; return i >= 0 && j >= 0 && i < ni && j < nj ? is[j * ni + i] : (u8)NONE; }
  Tile& place(int i, int j) { return slot[mod(j, N) * N + mod(i, N)]; }
  bool lies(int i, int j) { const Tile& s = place(i, j); return s.at && s.i == i && s.j == j; }
  bool wants(int i, int j) const { return on && i >= oi && j >= oj && i < oi + N && j < oj + N; }
  bool has(int i, int j) { return wants(i, j) && lies(i, j); }
  bool shows() const { return box[2] > box[0]; }
  bool covers(const Tile& s) const { return s.at && shows() && box[0] < (s.i + 1) * T && box[2] > s.i * T && box[1] < (s.j + 1) * T && box[3] > s.j * T; }
  // the box of tiles that are all in, round the camera's own: from what is shown already, as far as that is still wanted, so that it only grows where it can go
  bool whole(int ci, int cj, double* o) {
    if (!has(ci, cj)) return false; int a = ci, b = cj, c = ci, d = cj;
    const int s[4] = {(int)hi(oi, fl(box[0] / T)), (int)hi(oj, fl(box[1] / T)), (int)lo(oi + N, ce(box[2] / T)) - 1, (int)lo(oj + N, ce(box[3] / T)) - 1}; if (shows() && s[0] <= ci && s[2] >= ci && s[1] <= cj && s[3] >= cj) { a = s[0]; b = s[1]; c = s[2]; d = s[3]; }
    const auto row = [&](int j) { for (int i = a; i <= c; i++) if (!has(i, j)) return false; return true; }; const auto col = [&](int i) { for (int j = b; j <= d; j++) if (!has(i, j)) return false; return true; };
    for (bool more = true; more;) { more = false; if (row(b - 1)) { b--; more = true; } if (row(d + 1)) { d++; more = true; } if (col(a - 1)) { a--; more = true; } if (col(c + 1)) { c++; more = true; } } o[0] = a * T; o[1] = b * T; o[2] = (c + 1) * T; o[3] = (d + 1) * T; return true;
  }
  // a side of what is shown, moved: inwards as it likes, outwards only over tiles that are in from end to end (another side may not have left the ground behind yet)
  void side(int k, double to, double most) {
    const double v = box[k] + hi(-most, lo(most, to - box[k])); if (k < 2 ? v >= box[k] : v <= box[k]) { box[k] = v; return; }
    const int o = k % 2 ? 0 : 1, was = k < 2 ? fl(box[k] / T) : ce(box[k] / T) - 1, is_ = k < 2 ? fl(v / T) : ce(v / T) - 1; if (is_ != was) for (int q = fl(box[o] / T); q * T < box[o + 2]; q++) if (!(o ? lies(is_, q) : lies(q, is_))) { box[k] = (k < 2 ? was : was + 1) * T; return; } box[k] = v;
  }
  void frame(double x, double z, double now) {
    const double u = x / T - N / 2, v = z / T - N / 2, dt = lo(0.1, hi(0., (now - t) / 1000)); t = now; if (!on || ab(u - oi) > 0.7) oi = near(u); if (!on || ab(v - oj) > 0.7) oj = near(v); on = true;
    double to[4]; const bool was = shows(); if (!whole(fl(x / T), fl(z / T), to)) { memset(box, 0, sizeof box); return; } if (!was) { box[0] = box[2] = x; box[1] = box[3] = z; }
    for (int k = 0; k < 4; k++) side(k, to[k], MOVE * dt); if (box[2] <= box[0] || box[3] <= box[1]) { box[0] = x; box[1] = z; box[2] = x + 0.01; box[3] = z + 0.01; }
  }
  Tile* put() {
    for (Tile& g : going) if (g.at == IN) { if (wants(g.i, g.j) && covers(place(g.i, g.j))) continue; g.at = FREE; return &g; } return 0;
  }
  bool best(double x, double z, int& bi, int& bj) {
    double most = 1e300; for (int j = oj; on && j < oj + N; j++) for (int i = oi; i < oi + N; i++) { if (of(i, j) != THERE || lies(i, j)) continue; bool has_ = false; for (const Tile& g : going) has_ |= g.at && g.i == i && g.j == j; if (has_) continue; const double a = (i + 0.5) * T - x, b = (j + 0.5) * T - z, d = a * a + b * b; if (d < most) { most = d; bi = i; bj = j; } } return most < 1e300;
  }
};
static double seen[2]; static i32 said[4];
}
// how many tiles across, by tier (0 Low .. 3 Ultra), the largest picture the device has and whether it reads ETC2
EX(npAcross) int npAcross(int tier, int big, int etc2) { return etc2 && big >= 8 * 1024 && tier >= 2 ? 8 : 4; }
// text: photo.json's, { tile, is: runs of what there is, [j, first i, last i ...] }. 0: it isn't one
EX(npNew) nearphoto::Window* npNew(const u8* text, u32 n, int N) {
  using namespace nearphoto; AtHome h; game::Row<i32> r = {}; double T = 0; ::Json J(text, n); J.obj([&](::Json::Str k) { if (k.is("tile")) T = J.num(); else if (k.is("is")) J.arr([&] { r.push((i32)J.num()); }); else J.skip(); });
  bool good = J.done() && T > 0 && r.n && r.n % 3 == 0 && N > 0 && N <= MOST; int a = 1 << 30, b = a, c = -a, d = -a; for (int k = 0; good && k < r.n; k += 3) { const i32* q = r.p + k; if (q[1] > q[2] || q[1] < -4096 || q[2] > 4096 || q[0] < -4096 || q[0] > 4096) good = false; a = lo(a, q[1]); c = hi(c, q[2]); b = lo(b, q[0]); d = hi(d, q[0]); }
  if (!good) { hfree(r.p); return 0; } Window* w = (Window*)halloc(sizeof(Window)); memset((void*)w, 0, sizeof *w); w->N = N; w->T = T; w->i0 = a; w->j0 = b; w->ni = c - a + 1; w->nj = d - b + 1; w->is = (u8*)halloc((u32)(w->ni * w->nj)); memset(w->is, 0, (u32)(w->ni * w->nj)); for (int k = 0; k < r.n; k += 3) for (int i = r.p[k + 1]; i <= r.p[k + 2]; i++) w->is[(r.p[k] - b) * w->ni + i - a] = THERE; hfree(r.p); return w;
}
EX(npFrame) const double* npFrame(nearphoto::Window* w, double x, double z, double now) { static double o[5]; w->frame(x, z, now); nearphoto::seen[0] = x; nearphoto::seen[1] = z; memcpy(o, w->box, 32); o[4] = 1 / (w->N * w->T); return o; }
EX(npPut) const i32* npPut(nearphoto::Window* w) { using namespace nearphoto; Tile* g = w->put(); if (!g) return 0; const bool good = w->wants(g->i, g->j); if (good) w->place(g->i, g->j) = {g->i, g->j, 1}; said[0] = good ? Window::mod(g->i, w->N) : -1; said[1] = Window::mod(g->j, w->N); said[2] = g->i; said[3] = g->j; return said; }
EX(npNext) const i32* npNext(nearphoto::Window* w) { using namespace nearphoto; for (Tile& g : w->going) if (!g.at) { if (!w->best(seen[0], seen[1], said[0], said[1])) return 0; g = {said[0], said[1], BUSY}; return said; } return 0; }
EX(npCame) void npCame(nearphoto::Window* w, int i, int j, int good) { using namespace nearphoto; for (Tile& g : w->going) if (g.at == BUSY && g.i == i && g.j == j) { g.at = good ? IN : FREE; if (!good) w->is[(j - w->j0) * w->ni + i - w->i0] = LOST; } }
// is all that there is round here in (tools, tests)
EX(npFull) int npFull(nearphoto::Window* w) { using namespace nearphoto; for (const Tile& g : w->going) if (g.at) return 0; int i, j; return w->on && !w->best(0, 0, i, j); }
EX(npEnd) void npEnd(nearphoto::Window* w) { hfree(w->is); hfree(w); }

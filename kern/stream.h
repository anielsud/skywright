// What of a place is wanted near the camera (game/ARCHITECTURE.md "Streaming and drawing"): one grid of pieces a kind (first the
// baked layout's 500 m chunks), the camera's track, what to fetch and drop, which mesh to make next, which to draw and at what
// level, the fades between levels, and which ground is covered by drawn pieces. The page's side fetches files, posts jobs and
// wraps results (src/streamK.js); it is told what to do as a list of numbers, a piece's index first.
#pragma once
#include "world.h"
#include "row.h"
namespace game {
enum { COARSE = 1, FINE = 2, BOTH = 3 }; // (a level is a bit: asked, have; shown is one of them, 0 not drawn)
struct Patch { u8 is, held, asked, have, shown, drawn, wait, need; i8 fdir, fstep; double fade, since; }; // (is: baked; held: its file asked for or in; wait: its baked points on their way; since: first near, ms, 0 not)
struct Reach { double fine, load, drop, ahead; }; // (m, m, m, s)
struct AskFor { i32 k; u8 lv; double t; }; // (in the order asked: the first of two as near goes first)
struct Due { double d; i32 k, lv; };
static const int WIN_N = 22, WIN_U = 16, FSTEPS = 12, FINE_N = 88, FINE_U = FINE_N * FINE_N / 32; static const double FINE_M = 100; static const double FADE_S = 2;
struct Stream {
  double S; i32 i0, j0, n; Reach r; Patch* p; u8* mask; u32 bits[WIN_U]; i32 wx, wz, ver, dirty, left; u32 fine[FINE_U]; i32 fx, fz, fv, fs; // (ver: the mask's changes; dirty: something to look at though the camera is still; left: pieces held)
  double x, z, vx, vz, vt, px, pz, sx, sz, sex, sez, dx, dz, ft; Row<i32> out, fading; Row<AskFor> q;
  int at(int i, int j) const { i -= i0; j -= j0; return i >= 0 && j >= 0 && i < n && j < n ? j * n + i : -1; }
  double cx(int k) const { return (i0 + k % n + 0.5) * S; }
  double cz(int k) const { return (j0 + k / n + 0.5) * S; }
  double off(int k) const { return hyp2(cx(k) - x, cz(k) - z); }
  // from the camera's track (where it is to where it will be r.ahead s on)
  double track(double a, double b) const { const double ex = vx * r.ahead, ez = vz * r.ahead, l = ex * ex + ez * ez, t = l ? clampd(((a - x) * ex + (b - z) * ez) / l, 0, 1) : 0; return hyp2(a - x - ex * t, b - z - ez * t); }
  // the order meshes are made in: fine near the track or waited on, then coarse, then fine further off
  double prio(int k, int lv) const { const double d = track(cx(k), cz(k)); return lv == FINE ? (d < r.fine || p[k].need ? d : 2e5 + d) : 1e5 + d; }

  // the camera now (t, ms): its speed over about half a second; a jump isn't a speed
  void look(double X, double Z, double t) {
    x = X; z = Z; const double dt = (t - vt) / 1000; if (!vt || dt > 2) { vt = t; px = X; pz = Z; return; } if (dt <= 0.05) return;
    const double a = (X - px) / dt, b = (Z - pz) / dt, k = dt / 0.5 < 1 ? dt / 0.5 : 1; if (hyp2(a, b) > 3000) vx = vz = 0; else { vx += (a - vx) * k; vz += (b - vz) * k; } vt = t; px = X; pz = Z;
  }
  // what came in reach (out: its index) and what fell out of it (~index), about every 100 m (one ahead on a fast plane's track is kept, however far it is now)
  int scan(bool drops) {
    out.n = 0; const double ex = x + vx * r.ahead, ez = z + vz * r.ahead; if (hyp2(x - sx, z - sz) < 100 && hyp2(ex - sex, ez - sez) < 100) return 0; sx = x; sz = z; sex = ex; sez = ez;
    if (drops) for (int k = 0; k < n * n; k++) if (p[k].held == 2 && off(k) > r.drop && track(cx(k), cz(k)) > r.load) out.push(~k);
    const double lx = x < ex ? x : ex, hx = x < ex ? ex : x, lz = z < ez ? z : ez, hz = z < ez ? ez : z;
    for (int i = (int)fl((lx - r.load) / S); i <= (int)fl((hx + r.load) / S); i++) for (int j = (int)fl((lz - r.load) / S); j <= (int)fl((hz + r.load) / S); j++) { const int k = at(i, j); if (k < 0 || !p[k].is || p[k].held || track(cx(k), cz(k)) > r.load) continue; out.push(k); }
    return out.n;
  }
  bool ask(int k, int lv, double t) { if (p[k].asked & lv) return false; p[k].asked |= lv; q.push({k, (u8)lv, t}); return true; }
  // the next mesh to make: its index * 4 + level, -1 none; sparing: nothing but the first two bands (a worker isn't taken from what the loading screen waits for)
  int next(bool sparing, double* asked) {
    int b = -1; double bp = 1e300; for (int i = 0; i < q.n; i++) { if (p[q.p[i].k].wait) continue; const double v = prio(q.p[i].k, q.p[i].lv); if (v < bp) { bp = v; b = i; } } if (b < 0 || (sparing && bp >= 2e5)) return -1;
    const AskFor a = q.p[b]; q.cut(b); *asked = a.t; return a.k * 4 + a.lv;
  }
  // which to draw at another level, the nearest first (index * 4 + level); fades: a fine one fades out before it is drawn coarse
  int due(bool fades, double t) {
    out.n = 0; if (!dirty && ab(x - dx) < 20 && ab(z - dz) < 20) return 0; dx = x; dz = z; dirty = 0; areset(); Vec<Due> L;
    for (int k = 0; k < n * n; k++) { Patch& c = p[k]; if (!c.have) continue; const double d = off(k); const int want = d < r.fine ? FINE : COARSE; if (want == COARSE && c.shown) ask(k, COARSE, t);
      const int lv = c.have & want ? want : !c.shown ? c.have : 0;
      if (c.shown == FINE && c.fade > 0 && fades) { if (lv == COARSE) { if (c.fdir >= 0) { c.fdir = -1; fades1(k); } continue; } if (want == FINE && c.fdir < 0) { c.fdir = 1; fades1(k); } }
      if (lv && lv != c.shown) L.push({d, k, lv}); }
    msort(L.p, L.n, [](const Due& a, const Due& b) { return a.d < b.d; }); for (int i = 0; i < L.n; i++) out.push(L.p[i].k * 4 + L.p[i].lv); return out.n;
  }
  void fades1(int k) { for (int i = 0; i < fading.n; i++) if (fading.p[i] == k) return; fading.push(k); }
  static int stepOf(double f) { return (int)jround(f * FSTEPS); }
  // drawn at a level: a fine one fades in (fade) or is itself at once
  void show(int k, int lv, bool fade) { Patch& c = p[k]; c.shown = (u8)lv; if (lv == FINE && fade) { c.fade = 0; c.fdir = 1; c.fstep = 0; fades1(k); } else { c.fade = 1; c.fdir = 0; c.fstep = FSTEPS; } }
  // the fades a step on (t, ms); one faded out is due its coarse level
  void fadeOn(double t) {
    const double dt = clampd((t - (ft ? ft : t)) / 1000, 0, 0.1); ft = t;
    for (int i = 0; i < fading.n;) { Patch& c = p[fading.p[i]]; c.fade = clampd(c.fade + c.fdir * dt / FADE_S, 0, 1); c.fstep = (i8)stepOf(c.fade); if ((c.fdir > 0 && c.fade >= 1) || (c.fdir < 0 && c.fade <= 0) || c.shown != FINE) { if (c.fdir < 0) dirty = 1; c.fdir = 0; fading.cut(i); } else i++; }
  }
  // the ground covered by drawn pieces: a byte a piece, and a window of bits round the camera for the shaders
  void bit(int k, bool on) { const int i = i0 + k % n - wx, j = j0 + k / n - wz; if (i < 0 || j < 0 || i >= WIN_N || j >= WIN_N) return; const int b = j * WIN_N + i; if (on) bits[b >> 5] |= 1u << (b & 31); else bits[b >> 5] &= ~(1u << (b & 31)); }
  // where there is new ground (squares.h: 400 m squares beside pieces of 500), a window of cells of 100 m: fine, the old ground covered by a piece or a square
  // drawn, its water with it. True: changed
  bool squared() const { return MAP.on > 0; }
  bool pieceAt(double X, double Z) const { const int i = (int)fl(X / S) - i0, j = (int)fl(Z / S) - j0; return i >= 0 && j >= 0 && i < n && j < n && mask[j * n + i]; }
  bool fineWindow() {
    const int q = (int)jround(S / FINE_M), a = (int)jround(x / S) * q - FINE_N / 2, b = (int)jround(z / S) * q - FINE_N / 2; if (fs != MAP.ver) { fs = MAP.ver; ver++; } if (a == fx && b == fz && fv == ver) return false; fx = a; fz = b; fv = ver;
    memset(fine, 0, sizeof fine); for (int j = 0; j < FINE_N; j++) for (int i = 0; i < FINE_N; i++) { const double X = (fx + i + .5) * FINE_M, Z = (fz + j + .5) * FINE_M; const int k = j * FINE_N + i; if (pieceAt(X, Z) || squares::shown(X, Z)) fine[k >> 5] |= 1u << (k & 31); } return true;
  }
  bool window() { const int a = (int)fl(x / S) - WIN_N / 2, b = (int)fl(z / S) - WIN_N / 2; if (a == wx && b == wz) return false; wx = a; wz = b; memset(bits, 0, sizeof bits); for (int k = 0; k < n * n; k++) if (mask[k]) bit(k, true); return true; }
  void mark(int k, bool on) { if (p[k].drawn == on) return; window(); p[k].drawn = on; mask[k] = on ? 255 : 0; bit(k, on); ver++; }
  bool covered(double x0, double z0, double x1, double z1) const {
    if (squared()) { for (double Z = fl(z0 / FINE_M); Z * FINE_M < z1 - 1e-3; Z++) for (double X = fl(x0 / FINE_M); X * FINE_M < x1 - 1e-3; X++) if (!squares::shown((X + .5) * FINE_M, (Z + .5) * FINE_M) && !pieceAt((X + .5) * FINE_M, (Z + .5) * FINE_M)) return false; return true; }
    const int a = (int)fl(x0 / S) - i0, c = (int)fl(z0 / S) - j0; int b = (int)fl((x1 - 1e-3) / S) - i0, d = (int)fl((z1 - 1e-3) / S) - j0; if (b < a) b = a; if (d < c) d = c; if (a < 0 || c < 0 || b >= n || d >= n) return false;
    for (int j = c; j <= d; j++) for (int i = a; i <= b; i++) if (!mask[j * n + i]) return false; return true;
  }
  // what covered() goes by in a box, as one number: 0 none of it covered; another when it may answer otherwise anywhere in it (whatever covered() comes to read is
  // to be read here too: land.h trims the core terrain again only when this changes)
  u32 print(double x0, double z0, double x1, double z1) const {
    const int a = (int)fl(x0 / S) - i0, b = (int)fl(x1 / S) - i0, c = (int)fl(z0 / S) - j0, d = (int)fl(z1 / S) - j0; u32 h = 1; bool any = false;
    for (int j = c > 0 ? c : 0; j <= d && j < n; j++) for (int i = a > 0 ? a : 0; i <= b && i < n; i++) { const u8 v = mask[j * n + i]; any |= v != 0; h = (h ^ v) * 16777619u; } if (squared()) any |= squares::print(x0, z0, x1, z1, h); return any ? h : 0;
  }
  void drop(int k) { for (int i = q.n - 1; i >= 0; i--) if (q.p[i].k == k) q.cut(i); for (int i = 0; i < fading.n; i++) if (fading.p[i] == k) { fading.cut(i); break; } mark(k, false); const u8 is = p[k].is, need = p[k].need; memset(&p[k], 0, sizeof(Patch)); p[k].is = is; p[k].need = need; left--; }
  // (looked at a few times a second: tools and telemetry) fine meshes near still to make, and pieces near for over 2 s and not drawn fine
  void late(double t, double* o) {
    int w = 0, l = 0; for (int i = 0; i < q.n; i++) if (q.p[i].lv == FINE && off(q.p[i].k) < r.fine) w++;
    for (int k = 0; k < n * n; k++) { Patch& c = p[k]; if (!c.is || off(k) >= r.fine) { c.since = 0; continue; } if (!c.since) c.since = t; if (c.shown != FINE && t - c.since > 2000) l++; } o[0] = w; o[1] = l;
  }
  void free() { hfree(p); hfree(mask); hfree(out.p); hfree(fading.p); hfree(q.p); }
};
}

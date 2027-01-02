// The insides of a city's road tunnels near by (#1026): a near square's own TUBE triangles again (squares.h), each corner with how far along the tunnel and how far up its wall it is, so that gfx/materials/tube_low.mat
// can put tiles, a ledge and its railing, lamps' light and dirt on them (the pictures: tools/bake/tunnel_pictures.py). sheets.h draws it over the square, exactly in its place.
//   walls     run on: the pieces of a wall, each a metre or so, follow each other the way their own corners go round (next); along is counted over them
//   lamps     hang 7 m apart (the placed part tunnel_lamp, parts.h): along is stretched a little so that every lamp is at a whole number of 7 m, as the lamp in the picture is
//   railways  a tunnel over ballast is a railway's: no tiles in there, no ledge: bare concrete (Vert roof: 2 its walls, 3 its ceiling)
//   ceiling   along and across, the way the nearest wall goes; the lamps the same
#pragma once
#include "squares.h"
#include "parts.h"
namespace tubes {
using namespace squares;
struct Vert { u16 x, y, z, pad; float u, v, off, up; i8 tx, tz, roof, ny; }; // (x, y, z: as the square's own corners; u, v m; off, up: the nearest row of lamps, m off this wall and over its foot: 0 none near; tx, tz: which way u goes)
static inline bool same(const u32* a, const u32* b) { for (u32 k = 0; k < sizeof(Vert) / 4; k++) if (a[k] != b[k]) return false; return true; }
struct Made { Vert* v; u32* ix; int nv, ni, walls; };
static const float LEN = 7, NEAR_LAMP = 11; static inline float ease(float d, float over) { const float m = .15f * (over < 0 ? -over : over) + 1e-4f; return d > m ? m : d < -m ? -m : d; } // (where two rows meet, from the one's lamps to the other's bit by bit)
static inline float wrap(float d) { return d - LEN * __builtin_floorf(d / LEN + .5f); } // (to the nearest whole 7 m)
static inline bool lamp(const char* n) { for (const char* q = "tunnel_lamp"; *q; q++, n++) if (*n != *q) return false; return true; }
struct L3 { float x, y, z; };
struct Lamps { const L3* p; int n;
  // what u should be at a point, mod 7, going the way t; and the nearest row's place: across (the way n), height
  bool at(const float* P, const float* t, const float* n, float& u, float& off, float& h) const {
    float best = 1e9f; int w = -1; for (int k = 0; k < this->n; k++) { const float x = p[k].x - P[0], y = p[k].y - P[1], z = p[k].z - P[2], d = x * x + z * z; if (y > -3 && y < 8 && d < best && x * n[0] + z * n[1] > -1) { best = d; w = k; } } if (w < 0 || best > NEAR_LAMP * NEAR_LAMP) return false;
    const auto go = [&](int k) { return (p[k].x - P[0]) * t[0] + (p[k].z - P[2]) * t[1]; }; const auto side = [&](int k) { return (p[k].x - P[0]) * n[0] + (p[k].z - P[2]) * n[1]; }; const float s0 = go(w); off = side(w); h = p[w].y; float a = s0 <= 0 ? s0 : -1e9f, b = s0 > 0 ? s0 : 1e9f;
    for (int k = 0; k < this->n; k++) { const float y = p[k].y - p[w].y; if (k == w || y > 2 || y < -2) continue; const float s = go(k), o = side(k) - off; if (s < -9 || s > 9 || o > 2 || o < -2) continue; if (s <= 0 && s > a) a = s; if (s > 0 && s < b) b = s; }
    u = a > -99 && b < 99 && b - a > 5.5f && b - a < 8.5f ? LEN * -a / (b - a) : -s0; return true;
  } };
// has: whether there is any at all, and how many
static u32 count(const Head& h) { u32 n = 0; for (u32 t = (u32)h.part[P_HARD]; t < (u32)h.part[P_SEA]; t++) n += corner(h, t, 0)->k == TUBE; return n; }
// whether what lies under a point of a square's tunnels (m in the square) is a railway's bed
static bool rail(const Head& h, float x, float y, float z) { double best = -1e9; bool on = false; faces(&h, x + h.a * SIDE_M, z + h.c * SIDE_M, [&](const Face& f) { if (f.up && f.y < y + 1 && f.y > y - 9 && f.y > best && f.kind != TUBE && f.kind != LAMP) { best = f.y; on = f.kind == BALLAST; } }); return on; }
static Made make(const Head& h, const placed::Head* parts) {
  Made M = {}; const u32 nt = count(h); if (!nt) return M; u32* T = anew<u32>(nt); { u32 n = 0; for (u32 t = (u32)h.part[P_HARD]; t < (u32)h.part[P_SEA]; t++) if (corner(h, t, 0)->k == TUBE) T[n++] = t; }
  const auto place = [&](const V& v, float* o) { o[0] = v.x * .01f; o[1] = h.cm(v.y) * .01f; o[2] = v.z * .01f; };
  // its lamps
  Lamps L = {}; if (parts && placed::has()) { L3* l = anew<L3>((u32)parts->n + 1); const placed::Lib& B = *placed::store().lib; for (int k = 0; k < parts->n; k++) { const placed::Place& p = parts->pl()[k]; if (placed::gone(p) || !lamp(B.part()[p.part].name)) continue; l[L.n++] = {(float)(p.q[0] * placed::UNIT_M), (float)(parts->base + p.q[1] * placed::UNIT_M), (float)(p.q[2] * placed::UNIT_M)}; } L.p = l; }
  // the walls' pieces: from one corner over the ground to the next, whatever triangles stand on it
  struct Seg { u16 ax, az, bx, bz; float y0[2], len, t[2], u[2], off[2], up[2]; int next, prev; bool rail; }; Seg* S = anew<Seg>(nt); i32* of = anew<i32>(nt); int ns = 0; u32 size = 64; while (size < nt * 2) size *= 2; i32* tab = anew<i32>(size); memset(tab, 0xff, size * 4); const auto hash = [&](u32 a, u32 b) { u32 x = a * 2654435761u ^ b * 2246822519u; x ^= x >> 15; x *= 3266489917u; return (x ^ x >> 13) & (size - 1); };
  for (u32 i = 0; i < nt; i++) {
    double n[3]; flatN(h, T[i], n); of[i] = -1; if (n[1] > .6 || n[1] < -.6) continue; const double l = __builtin_sqrt(n[0] * n[0] + n[2] * n[2]); if (!(l > 0)) continue; /* (no size: it goes no way at all, and has no first or last corner: the app stopped there, where reading at 0 isn't let pass as in a browser) */ const double tx = -n[2] / l, tz = n[0] / l; const V *c[3], *a = 0, *b = 0; double lo_ = 1e18, hi_ = -1e18;
    for (int e = 0; e < 3; e++) { c[e] = corner(h, T[i], e); const double s = c[e]->x * tx + c[e]->z * tz; if (s < lo_) { lo_ = s; a = c[e]; } if (s > hi_) { hi_ = s; b = c[e]; } } const float dx = ((float)b->x - a->x) * .01f, dz = ((float)b->z - a->z) * .01f, d = __builtin_sqrtf(dx * dx + dz * dz); if (d < .005f) continue;
    u32 q = hash((u32)a->x << 16 | a->z, (u32)b->x << 16 | b->z); int s = -1; for (;; q = (q + 1) & (size - 1)) { s = tab[q]; if (s < 0 || (S[s].ax == a->x && S[s].az == a->z && S[s].bx == b->x && S[s].bz == b->z)) break; }
    if (s < 0) { s = tab[q] = ns++; S[s] = {a->x, a->z, b->x, b->z, {1e9f, 1e9f}, d, {dx / d, dz / d}, {}, {}, {}, -1, -1, false}; }
    for (int e = 0; e < 3; e++) { const float y = h.cm(c[e]->y) * .01f; const int w = c[e]->x == b->x && c[e]->z == b->z; if (!w && (c[e]->x != a->x || c[e]->z != a->z)) continue; if (y < S[s].y0[w]) S[s].y0[w] = y; } of[i] = s;
  }
  for (int s = 0; s < ns; s++) for (int w = 0; w < 2; w++) if (S[s].y0[w] > 1e8f) S[s].y0[w] = S[s].y0[1 - w];
  // one after another: where more than one goes on from a corner, the one that turns least
  memset(tab, 0xff, size * 4); i32* more = anew<i32>(ns + 1); for (int s = 0; s < ns; s++) { const u32 q = hash((u32)S[s].ax << 16 | S[s].az, 7); more[s] = tab[q]; tab[q] = s; }
  // (a piece that stands on one corner only has its foot at the other from whatever else stands there: the lowest of any wall at that spot, but of a tunnel under this one)
  { i32* spot = anew<i32>(size); memset(spot, 0xff, size * 4); struct Foot { u16 x, z; float y; }; Foot* F = anew<Foot>(nt * 3); int nf = 0; const auto foot = [&](u16 x, u16 z) { u32 q = hash((u32)x << 16 | z, 11); for (; spot[q] >= 0; q = (q + 1) & (size - 1)) if (F[spot[q]].x == x && F[spot[q]].z == z) break; if (spot[q] < 0) { if (nf > (int)size - 2) return 0; spot[q] = nf; F[nf++] = {x, z, 1e9f}; } return (int)spot[q]; };
    for (u32 i = 0; i < nt; i++) if (of[i] >= 0) for (int e = 0; e < 3; e++) { const V& c = *corner(h, T[i], e); Foot& f = F[foot(c.x, c.z)]; const float y = h.cm(c.y) * .01f; if (y < f.y) f.y = y; }
    for (int s = 0; s < ns; s++) for (int w = 0; w < 2; w++) { const float y = F[foot(w ? S[s].bx : S[s].ax, w ? S[s].bz : S[s].az)].y; if (S[s].y0[w] - y < 6) S[s].y0[w] = y; }
    for (int s = 0; s < ns; s++) { float *y = S[s].y0, d = y[0] - y[1]; if (d > 1 + .2f * S[s].len) y[0] = y[1]; else if (-d > 1 + .2f * S[s].len) y[1] = y[0]; } } /* (a corner of the ceiling only, with no foot under it: no road is that steep) */
  for (int s = 0; s < ns; s++) { float best = .3f; int w = -1; for (int k = tab[hash((u32)S[s].bx << 16 | S[s].bz, 7)]; k >= 0; k = more[k]) { if (S[k].ax != S[s].bx || S[k].az != S[s].bz || S[k].prev >= 0 || k == s) continue; const float y = S[k].y0[0] - S[s].y0[1]; if (y > 2 || y < -2) continue; const float d = S[k].t[0] * S[s].t[0] + S[k].t[1] * S[s].t[1]; if (d > best) { best = d; w = k; } } S[s].next = w; if (w >= 0) S[w].prev = s; }
  // along each wall: counted, and put right by the lamps
  u8* done = azero<u8>(ns + 1); i32* run = anew<i32>(ns + 1); float *at = anew<float>(ns + 2), *fix = anew<float>(ns + 2);
  for (int pass = 0; pass < 2; pass++) for (int s0 = 0; s0 < ns; s0++) { // (first those that begin somewhere, then those that go round)
    if (done[s0] || (!pass && S[s0].prev >= 0)) continue; int m = 0; for (int s = s0; s >= 0 && !done[s]; s = S[s].next) { done[s] = 1; run[m++] = s; } float go = LEN * (float)(hash(S[s0].ax, S[s0].az) % 7), had = 0; int first = -1;
    for (int k = 0; k <= m; k++) { Seg& g = S[run[k < m ? k : m - 1]]; const int w = k == m; const float P[3] = {(w ? g.bx : g.ax) * .01f, g.y0[w], (w ? g.bz : g.az) * .01f}, n[2] = {g.t[1], -g.t[0]}; at[k] = go; if (!w) go += g.len; float u = 0, off = 0, y = 0; const bool lit = L.at(P, g.t, n, u, off, y); if (lit) { if (first < 0) { first = k; had = wrap(u - at[k]); } else had += ease(wrap(u - at[k] - had), at[k] - at[k - 1]); } fix[k] = had; if (lit) { const float up = y - P[1]; if (!w) { g.off[0] = off; g.up[0] = up; } if (k) { Seg& b = S[run[k - 1]]; b.off[1] = off; b.up[1] = up; } } }
    bool bed = false; if (first < 0) { const Seg& g = S[run[m / 2]]; for (float in_ = 1; in_ < 4; in_ += 1.3f) bed |= rail(h, (g.ax + g.bx) * .005f + g.t[1] * in_, g.y0[0] + .5f, (g.az + g.bz) * .005f - g.t[0] * in_); } for (int k = 0; k < m; k++) S[run[k]].rail = bed;
    for (int k = 0; k < first; k++) fix[k] = fix[first]; for (int k = 0; k < m; k++) { S[run[k]].u[0] = at[k] + fix[k]; S[run[k]].u[1] = at[k + 1] + fix[k + 1]; }
  }
  // the corners, each once
  Vert* out = anew<Vert>(nt * 3); u32* ix = anew<u32>(nt * 3); int nv = 0; u32 big = 64; while (big < nt * 6) big *= 2; i32* seen = anew<i32>(big); memset(seen, 0xff, big * 4); const auto put = [&](const Vert& v) { const u32* w = (const u32*)&v; u32 x = 0; for (u32 k = 0; k < sizeof(Vert) / 4; k++) { x = (x ^ w[k]) * 2654435761u; x ^= x >> 15; } for (x &= big - 1; seen[x] >= 0; x = (x + 1) & (big - 1)) if (same((const u32*)(out + seen[x]), w)) return (u32)seen[x]; seen[x] = nv; out[nv] = v; return (u32)nv++; };
  const auto byte = [](float v) { return (i8)(v * 127 + (v < 0 ? -.5f : .5f)); }; int ni = 0;
  for (u32 i = 0; i < nt; i++) { if (of[i] < 0) continue; const Seg& g = S[of[i]]; for (int e = 0; e < 3; e++) { const V& c = *corner(h, T[i], e); const float w = (((float)c.x - g.ax) * g.t[0] + ((float)c.z - g.az) * g.t[1]) * .01f / g.len; /* (0 or 1, but for a corner partway along) */ const auto by = [&](const float* f) { return w < .001f ? f[0] : w > .999f ? f[1] : f[0] + (f[1] - f[0]) * w; }; const Vert v = {c.x, c.y, c.z, 0, by(g.u), (float)(h.cm(c.y) * .01) - by(g.y0), by(g.off), by(g.up), byte(g.t[0]), byte(g.t[1]), (i8)(g.rail ? 2 : 0), 0}; ix[ni++] = put(v); } } M.walls = ni / 3;
  // the ceiling, from a corner to those it shares a triangle with
  u32* R = anew<u32>(nt); int nr = 0; for (u32 i = 0; i < nt; i++) if (of[i] < 0) { const V &a = *corner(h, T[i], 0), &b = *corner(h, T[i], 1), &c = *corner(h, T[i], 2); const float ar = ((float)b.x - a.x) * ((float)c.z - a.z) - ((float)c.x - a.x) * ((float)b.z - a.z); if (ar != 0) R[nr++] = T[i]; }
  if (nr) {
    struct Node { u16 x, y, z; u8 on, rail; float t[2], u, v; i32 first; }; Node* N = anew<Node>((u32)nr * 3); i32 *nid = anew<i32>((u32)nr * 3), *link = anew<i32>((u32)nr * 3), *queue = anew<i32>((u32)nr * 3); int nn = 0; memset(seen, 0xff, big * 4);
    for (int i = 0; i < nr * 3; i++) { const V& c = *corner(h, R[i / 3], i % 3); u32 q = (((u32)c.x << 16 | c.z) * 2654435761u ^ c.y * 2246822519u); q ^= q >> 15; for (q &= big - 1; seen[q] >= 0; q = (q + 1) & (big - 1)) { const Node& o = N[seen[q]]; if (o.x == c.x && o.y == c.y && o.z == c.z) break; } if (seen[q] < 0) { seen[q] = nn; N[nn++] = {c.x, c.y, c.z, 0, 0, {1, 0}, 0, 0, -1}; } nid[i] = seen[q]; link[i] = N[nid[i]].first; N[nid[i]].first = i; }
    for (int k = 0; k < nn; k++) { Node& o = N[k]; float best = 1e18f; const float y = h.cm(o.y) * .01f; for (int s = 0; s < ns; s++) { const Seg& g = S[s]; const float x = ((float)g.ax + g.bx) * .5f - o.x, z = ((float)g.az + g.bz) * .5f - o.z, d = x * x + z * z; if (d < best && g.y0[0] < y && g.y0[0] > y - 12) { best = d; o.t[0] = g.t[0]; o.t[1] = g.t[1]; o.rail = g.rail; } } }
    for (int k0 = 0; k0 < nn; k0++) { if (N[k0].on) continue; int a = 0, b = 0; queue[b++] = k0; N[k0].on = 1; { float u, off, y; const float P[3] = {N[k0].x * .01f, (float)(h.cm(N[k0].y) * .01) - 4.8f, N[k0].z * .01f}, n[2] = {0, 0}; if (L.at(P, N[k0].t, n, u, off, y)) N[k0].u = u; }
      while (a < b) { const Node o = N[queue[a++]]; for (int i = o.first; i >= 0; i = link[i]) for (int e = 0; e < 3; e++) { Node& q = N[nid[i / 3 * 3 + e]]; if (q.on) continue; q.on = 1; queue[b++] = nid[i / 3 * 3 + e]; if (q.t[0] * o.t[0] + q.t[1] * o.t[1] < 0) { q.t[0] = -q.t[0]; q.t[1] = -q.t[1]; } const float dx = ((float)q.x - o.x) * .01f, dz = ((float)q.z - o.z) * .01f; q.u = o.u + dx * o.t[0] + dz * o.t[1]; q.v = o.v - dx * o.t[1] + dz * o.t[0]; float u, off, y; const float P[3] = {q.x * .01f, (float)(h.cm(q.y) * .01) - 4.8f, q.z * .01f}, n[2] = {0, 0}; if (L.at(P, q.t, n, u, off, y)) q.u += ease(wrap(u - q.u), __builtin_sqrtf(dx * dx + dz * dz)); } } }
    for (int i = 0; i < nr; i++) { const Node& o = N[nid[i * 3]]; for (int e = 0; e < 3; e++) { const Node& q = N[nid[i * 3 + e]]; const float to = o.u + ((float)q.x - o.x) * .01f * o.t[0] + ((float)q.z - o.z) * .01f * o.t[1]; const float over = o.v - ((float)q.x - o.x) * .01f * o.t[1] + ((float)q.z - o.z) * .01f * o.t[0], d = __builtin_sqrtf(((float)q.x - o.x) * ((float)q.x - o.x) + ((float)q.z - o.z) * ((float)q.z - o.z)) * .01f, du = wrap(q.u - to), dv = wrap(q.v - over); const auto fits = [&](float a) { return (a < 0 ? -a : a) < .25f * d + .01f; };
      /* (where two ways round met: by whole 7 m, and by what is left where that is little; else a joint in the panels there, not panels pulled out of shape) */ const Vert v = {q.x, q.y, q.z, 0, to + (fits(du) ? du : 0), over + (fits(dv) ? dv : 0), 0, 0, byte(q.t[0]), byte(q.t[1]), (i8)(o.rail ? 3 : 1), 0}; ix[ni++] = put(v); } }
  }
  M.v = out; M.ix = ix; M.nv = nv; M.ni = ni; return M;
}
}
// for tests: a near square's tunnels measured. o: triangles there are, made (but those with no size); the most and least u goes on for a metre along a wall; the lowest and highest v of a wall, m; lamps with a wall by them, how many of those aren't at a whole 7 m of it (by more than 0.35); how many triangles of the ceiling are pulled or squeezed by more than a third; how many are a railway's
EX(tubesTold) int tubesTold(int a, int c, double* o) {
  using namespace tubes; const Slot* s = slot(a, c); for (int k = 0; k < 10; k++) o[k] = 0; if (!s || !s->n) return 0; const Head& h = *s->n; areset(); const Made M = make(h, (const placed::Head*)s->p); o[0] = count(h); o[1] = M.ni / 3; o[2] = -1e9; o[3] = 1e9; o[4] = 1e9; o[5] = -1e9; if (!M.ni) return 0;
  for (int i = 0; i < M.ni; i += 3) { bool bad = false; for (int e = 0; e < 3; e++) { const Vert &p = M.v[M.ix[i + e]], &q = M.v[M.ix[i + (e + 1) % 3]]; const double x = ((double)q.x - p.x) * .01, z = ((double)q.z - p.z) * .01, t = (x * p.tx + z * p.tz) / 127, u = q.u - p.u, far = __builtin_sqrt(x * x + z * z); if (i / 3 >= M.walls) { const double v = q.v - p.v, r = __builtin_sqrt(u * u + v * v) / hi(far, .01); bad |= far > .8 && (r > 1.36 || r < .67); } else if (ab(t) > .8) { const double r = u / t; { if (r > o[2]) o[2] = r; if (r < o[3]) o[3] = r; } } if (i / 3 < M.walls) { if (p.v < o[4]) o[4] = p.v; if (p.v > o[5]) o[5] = p.v; } } o[8] += bad; o[9] += M.v[M.ix[i]].roof > 1; }
  if (s->p) { const placed::Head* P = (const placed::Head*)s->p; const placed::Part* B = placed::store().lib->part(); for (int k = 0; k < P->n; k++) { const placed::Place& p = P->pl()[k]; if (placed::gone(p) || !lamp(B[p.part].name)) continue; const double x = p.q[0] * placed::UNIT_M, y = P->base + p.q[1] * placed::UNIT_M, z = p.q[2] * placed::UNIT_M; double best = 36; const Vert* w = 0;
    for (int i = 0; i < M.walls * 3; i++) { const Vert& v = M.v[M.ix[i]]; const double X = x - v.x * .01, Z = z - v.z * .01, d = X * X + Z * Z, Y = h.cm(v.y) * .01 - v.v; if (d < best && y > Y && y < Y + 8) { best = d; w = &v; } } if (!w) continue; o[6]++; if (ab(wrap((float)(w->u + ((x - w->x * .01) * w->tx + (z - w->z * .01) * w->tz) / 127))) > .35) o[7]++; } }
  return M.ni / 3;
}

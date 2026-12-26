// A square's file of what drives and walks there (ways.h), version 2: how its numbers are written, in one place. pack() goes through a square's arrays (Raw) in the order
// of the file and says of each number what it is expected to be from those before it; what is written is only how far off that is. The same lines read (In, here) and
// write (tools/bake/ways.cpp, which makes these files from the road pipeline's: tools/proto/plan/TRAFFIC_FORMAT.md, where what each array means is written).
//   file      gzip of: FILE_MARK (its last byte the version), then as numbers of as many bytes as they need (num: 7 bits a byte, the low ones first, the top bit: more to come; the
//             sign in the lowest bit): the square a, c; base (cm); a count of each kind (G_*); of names, of their bytes; of wide numbers; flags. The names, a 0 after each. Then the columns pack() asks for, one after another, and the wide ones: all their low bytes, all their high ones
//   a column  a byte a number, its kind as pack() names it. (b) the difference, modulo 256. (s) the difference, modulo 65536, its sign in its lowest bit (0, -1, 1, -2 ...); 255: it is the next wide one
//   points    whole cm, as steps from the one before (line): a step goes the way the last one went, turned as much again as that one was, and is so many times as long as the points
//             lay apart before the bake thinned them (m: how many times); that is right to a cm or a few. Up and down it goes on as steeply, or
//             straight to its end where that is known. A turn starts and ends where its lanes do, a walk mostly where another one did
// Only sums that come out the same on every machine: + - * /, square roots, no joining of a product and a sum (-ffp-contract=off). Nothing here trusts a file: a number that leads nowhere is
// expected to be 0, and refused by whoever opens it.
#pragma once
namespace ways {
enum { G_L, G_LP, G_N, G_T, G_TP, G_M, G_J, G_G, G_W, G_WP, G_P, G_H, G_S, NG }; // (what a count is of: lanes, their points, what they run on into, turns, their points, what they meet, junctions, arms, walks, their points, posts, heads, signs)
#define WAYS_IN(X) X(l_n, u16, G_L) X(l_width, u8, G_L) X(l_speed, u8, G_L) X(l_class, u8, G_L) X(l_flags, u16, G_L) X(l_ctl, u8, G_L) X(l_group, u8, G_L) X(l_name, u16, G_L) X(l_twin, i16, G_L) \
  X(l_to_sq, u8, G_L) X(l_to, i16, G_L) X(l_to_leg, u8, G_L) X(l_from_sq, u8, G_L) X(l_from, i16, G_L) X(l_from_leg, u8, G_L) X(l_nnext, u8, G_L) X(l_merge_dm, u16, G_L) X(l_split_dm, u16, G_L) X(n_sq, u8, G_N) X(n_lane, u16, G_N) X(l_x, i16, G_LP) X(l_z, i16, G_LP) X(l_y, i16, G_LP) \
  X(t_n, u16, G_T) X(t_joint, u16, G_T) X(t_from_sq, u8, G_T) X(t_from, u16, G_T) X(t_to_sq, u8, G_T) X(t_to, u16, G_T) X(t_kind, u8, G_T) X(t_speed, u8, G_T) X(t_nmeet, u16, G_T) X(m_turn, u16, G_M) X(t_x, i16, G_TP) X(t_z, i16, G_TP) X(t_y, i16, G_TP) \
  X(j_x, i16, G_J) X(j_z, i16, G_J) X(j_y, i16, G_J) X(j_kind, u8, G_J) X(j_groups, u8, G_J) X(j_offset, u16, G_J) X(j_turn0, u16, G_J) X(j_nturns, u16, G_J) X(j_nlegs, u16, G_J) \
  X(g_yaw, i16, G_G) X(g_name, u16, G_G) X(g_class, u8, G_G) X(g_in, u8, G_G) X(g_out, u8, G_G) X(g_group, u8, G_G) X(g_ctl, u8, G_G) X(g_cross, i16, G_G) \
  X(w_n, u16, G_W) X(w_width, u8, G_W) X(w_kind, u8, G_W) X(w_joint, i16, G_W) X(w_leg, u8, G_W) X(w_x, i16, G_WP) X(w_z, i16, G_WP) X(w_y, i16, G_WP) \
  X(p_x, i16, G_P) X(p_z, i16, G_P) X(p_y, i16, G_P) X(p_joint, u16, G_P) X(p_nheads, u8, G_P) X(h_yaw, i16, G_H) X(h_group, u8, G_H) X(h_leg, u8, G_H) X(s_x, i16, G_S) X(s_z, i16, G_S) X(s_y, i16, G_S) X(s_yaw, i16, G_S) X(s_kind, u8, G_S)
#define FIELD_(n, t, g) t* n;
struct Raw { WAYS_IN(FIELD_) i32 n[NG]; i32 a, c, base, names, chars, wide, flags; u8* text; }; // (text: the names, a 0 after each)
#undef FIELD_
enum Err { OK, SHORT, BAD_HEADER, BAD_VERSION, BAD_SQUARE, MISSING, BAD_COUNT, BAD_LINK, BAD_POINTS, NERR };
static const u32 FILE_MARK = 0x02465254; // ("TRF", 2)
enum { MEETS = 1 }; // (flags: what the turns meet is written out; else a byte for every two turns of a junction: 0 they don't, 1 they do, + 1 the first waits, + 2 the second)

struct At { i32 x, z, y; };
struct Way { At to, last; }; // (a line gone through: where it ends, its last step)
static inline i32 near_(double v) { return (i32)__builtin_floor(v + .5); }
static inline double len_(double x, double z) { return __builtin_sqrt(x * x + z * z); }

template <class IO> struct Cols { typename IO::Col m0, a0, b0, m, a, b, y, e; };
// a line's n points from `at` on, whose first is known: its steps. dir: which way it sets out, more or less; end: where it ends, if known; sweep: it goes on turning; bumpy: up and down as it likes; unit: how far apart (cm) the points lay before it was thinned, more or less
// (1, 0: the way the last step went and the one before, 1 long; h: how far apart the points lay, going by the last step. Each step waits for the one before it, so there are few sums between two)
template <class IO> static Way line(IO& io, Cols<IO>& c, i16* X, i16* Z, i16* Y, int n, At p, At dir, const At* end, bool sweep, bool bumpy, double unit) {
  Way w = {p, {}}; const int m = end ? n - 1 : n; i32 sx = 0, sz = 0, sy = 0; double x1 = dir.x, z1 = dir.z, x0 = 0, z0 = 0, h = unit, steep = 0; { const double l = len_(x1, z1); if (l > 0) { x1 /= l; z1 /= l; } }
  if (end && !bumpy) { const double r = len_(end->x - p.x, end->z - p.z); steep = r > 2 ? (end->y - p.y) / r : 0; }
  typename IO::Col *M = &c.m0, *A = &c.a0, *B = &c.b0; for (int k = 1; k < m; k++) {
    double gx = x1, gz = z1; if (sweep && k > 2) { const double u = x1 * x0 + z1 * z0, v = z1 * x0 - x1 * z0; gx = x1 * u - z1 * v; gz = x1 * v + z1 * u; }
    const i32 times = io.times(*M, X[k], Z[k], h); const double t = times * h, vx = io.step(*A, X[k], t * gx), vz = io.step(*B, Z[k], t * gz), l = len_(vx, vz);
    io.s(c.y, Y[k], bumpy ? 0 : near_(steep * l)); x0 = x1; z0 = z1; if (l > 0) { const double q = 1 / l; x1 = vx * q; z1 = vz * q; if (!end) steep = Y[k] * q; } if (times == 1) h = l; else if (times > 1) h = l / times;
    sx += X[k]; sz += Z[k]; sy += Y[k]; M = &c.m; A = &c.a; B = &c.b; }
  if (m > 1) w.last = {X[m - 1], Z[m - 1], Y[m - 1]}; p = {(i16)(p.x + sx), (i16)(p.z + sz), (i16)(p.y + sy)};
  if (end && n > 1) { const int k = n - 1; io.s(c.e, X[k], end->x - p.x); io.s(c.e, Z[k], end->z - p.z); io.s(c.e, Y[k], end->y - p.y); w.last = {X[k], Z[k], Y[k]}; p = {(i16)(p.x + X[k]), (i16)(p.z + Z[k]), (i16)(p.y + Y[k])}; }
  w.to = p; return w;
}
// -> what is wrong (io.at: with which array)
template <class IO> static int pack(IO& io, Raw& R) {
#define COL_(c, n, name) io.at = name; auto c = io.col((u32)(n)); if (io.bad) return SHORT;
#define EACH_(kind, name, n, want) { COL_(col, n, #name) for (int k = 0; k < (n); k++) io.kind(col, R.name[k], want); }
  const int nl = R.n[G_L], nt = R.n[G_T], nj = R.n[G_J], ng = R.n[G_G], nw = R.n[G_W], np = R.n[G_P], nh = R.n[G_H], ns = R.n[G_S];
  // junctions, and which arms are whose
  EACH_(b, j_kind, nj, 0) EACH_(b, j_groups, nj, 0) EACH_(s, j_offset, nj, 0) EACH_(s, j_nlegs, nj, k ? R.j_nlegs[k - 1] : 4) EACH_(s, j_nturns, nj, 0) EACH_(s, j_turn0, nj, k ? R.j_turn0[k - 1] + R.j_nturns[k - 1] : 0) EACH_(s, j_x, nj, 0) EACH_(s, j_z, nj, 0) EACH_(s, j_y, nj, 0)
  i32* leg0 = io.template room<i32>(nj + 1); for (int k = 0; k < nj; k++) leg0[k + 1] = leg0[k] + R.j_nlegs[k]; i32* whose = io.template room<i32>(ng); for (int k = 0; k < nj; k++) for (int g = leg0[k]; g < leg0[k + 1] && g < ng; g++) whose[g] = k;
  auto arm = [&](int sq, int j, int leg) { if (sq != 4 || j < 0 || j >= nj || leg >= R.j_nlegs[j]) return -1; const int g = leg0[j] + leg; return g < ng ? g : -1; };
  auto middle = [&](int j) { return j >= 0 && j < nj ? At{R.j_x[j], R.j_z[j], R.j_y[j]} : At{}; };
  // lanes: from where to where; then their arms; then what a lane has from the arm it comes to
  EACH_(b, l_from_sq, nl, 0) EACH_(s, l_from, nl, 0) EACH_(b, l_from_leg, nl, 0) EACH_(b, l_to_sq, nl, 0) EACH_(s, l_to, nl, 0) EACH_(b, l_to_leg, nl, 0)
  auto to = [&](int k) { return arm(R.l_to_sq[k], R.l_to[k], R.l_to_leg[k]); }; auto from = [&](int k) { return arm(R.l_from_sq[k], R.l_from[k], R.l_from_leg[k]); };
  i32 *in = io.template room<i32>(ng), *out = io.template room<i32>(ng); for (int k = 0; k < nl; k++) { if (const int g = to(k); g >= 0) in[g]++; if (const int g = from(k); g >= 0) out[g]++; }
  EACH_(b, g_in, ng, in[k]) EACH_(b, g_out, ng, out[k]) EACH_(b, g_class, ng, 0) EACH_(b, g_ctl, ng, 0) EACH_(b, g_group, ng, 0) EACH_(s, g_name, ng, 0) EACH_(s, g_yaw, ng, 0)
  { int next = 0; COL_(col, ng, "g_cross") for (int k = 0; k < ng; k++) { io.o(col, R.g_cross[k], next); if (R.g_cross[k] >= 0) next = R.g_cross[k] + 1; } }
  EACH_(b, l_ctl, nl, to(k) < 0 ? 0 : R.g_ctl[to(k)]) EACH_(b, l_group, nl, to(k) < 0 ? 255 : R.g_group[to(k)])
  EACH_(s, l_name, nl, to(k) >= 0 ? R.g_name[to(k)] : from(k) >= 0 ? R.g_name[from(k)] : k ? R.l_name[k - 1] : 0) EACH_(b, l_class, nl, to(k) >= 0 ? R.g_class[to(k)] : from(k) >= 0 ? R.g_class[from(k)] : k ? R.l_class[k - 1] : 0)
  EACH_(b, l_speed, nl, 0) EACH_(b, l_width, nl, 0) EACH_(s, l_flags, nl, 0) EACH_(b, l_nnext, nl, 0) EACH_(s, l_merge_dm, nl, 0) EACH_(s, l_split_dm, nl, 0)
  { i32* tw = io.template room<i32>(nl); int next = 0; COL_(col, nl, "l_twin") for (int k = 0; k < nl; k++) { io.o(col, R.l_twin[k], tw[k] ? tw[k] - 1 : next); const int t = R.l_twin[k]; if (t > k && t < nl) tw[t] = k + 1; if (t >= 0) next = t + 1; } }
  EACH_(b, n_sq, R.n[G_N], 0) EACH_(s, n_lane, R.n[G_N], k ? R.n_lane[k - 1] + 1 : 0) EACH_(s, l_n, nl, 0)
  // turns: a junction's together, from one of the lanes that come to it onto one of those that leave it (s: its place among them, after the last one's; past them all, any other lane)
  { int k = 0; COL_(col, nt, "t_joint") for (int j = 0; j < nj && k < nt; j++) for (int i = 0; i < R.j_nturns[j] && k < nt; i++, k++) io.s(col, R.t_joint[k], j); for (; k < nt; k++) io.s(col, R.t_joint[k], 0); }
  EACH_(b, t_from_sq, nt, 4) EACH_(b, t_to_sq, nt, 4)
  { i32 *at = io.template room<i32>(nj + 2), *L = io.template room<i32>(nl); for (int e = 0; e < 2; e++) {
      const u8* sq = e ? R.l_from_sq : R.l_to_sq; const i16* J = e ? R.l_from : R.l_to; for (int j = 0; j < nj + 2; j++) at[j] = 0; auto here = [&](int k) { return sq[k] == 4 && J[k] >= 0 && J[k] < nj; };
      for (int k = 0; k < nl; k++) if (here(k)) at[J[k] + 2]++; for (int j = 2; j < nj + 2; j++) at[j] += at[j - 1]; for (int k = 0; k < nl; k++) if (here(k)) L[at[J[k] + 1]++] = k;
      u16* T = e ? R.t_to : R.t_from; const u8* S = e ? R.t_to_sq : R.t_from_sq; int was = 0; COL_(col, nt, e ? "t_to" : "t_from") for (int k = 0; k < nt; k++) { const int j = R.t_joint[k], sure = S[k] == 4 && j < nj; if (k && j != R.t_joint[k - 1]) was = 0; io.among(col, T[k], sure ? L + at[j] : L, sure ? at[j + 1] - at[j] : 0, was); } } }
  EACH_(b, t_kind, nt, 0) EACH_(b, t_speed, nt, 0) EACH_(s, t_n, nt, 0)
  if (R.flags & MEETS) { EACH_(s, t_nmeet, nt, 0) EACH_(s, m_turn, R.n[G_M], k ? R.m_turn[k - 1] + 1 : 0) }
  else { i64 two = 0; for (int j = 0; j < nj; j++) { if (R.j_turn0[j] + R.j_nturns[j] > nt) { io.at = "j_turn0"; return BAD_LINK; } two += (i64)R.j_nturns[j] * (R.j_nturns[j] - 1) / 2; } if (two > 1 << 24) { io.at = "j_nturns"; return BAD_COUNT; } COL_(col, two, "m_turn") if (!io.meets(col, R)) return BAD_COUNT; }
  // walks: the crossings are where the arms say
  EACH_(b, w_kind, nw, 0) EACH_(b, w_width, nw, 0) { i32* g1 = io.template room<i32>(nw); for (int g = 0; g < ng; g++) if (R.g_cross[g] >= 0 && R.g_cross[g] < nw) g1[R.g_cross[g]] = g + 1; EACH_(s, w_joint, nw, g1[k] ? whose[g1[k] - 1] : -1) EACH_(b, w_leg, nw, g1[k] ? g1[k] - 1 - leg0[whose[g1[k] - 1]] : 255) }
  EACH_(s, w_n, nw, 0)
  // posts and their heads, each turned to the arm it is for; signs, one an arm that has any
  EACH_(s, p_joint, np, k ? R.p_joint[k - 1] : 0) EACH_(b, p_nheads, np, 0) EACH_(b, h_leg, nh, 0) { i32* g1 = io.template room<i32>(nh); int i = 0; for (int k = 0; k < np; k++) for (int q = 0; q < R.p_nheads[k] && i < nh; q++, i++) g1[i] = arm(4, R.p_joint[k], R.h_leg[i]) + 1; EACH_(s, h_yaw, nh, g1[k] ? R.g_yaw[g1[k] - 1] : 0) EACH_(b, h_group, nh, g1[k] ? R.g_group[g1[k] - 1] : 0) }
  EACH_(b, s_kind, ns, 0) i32* sg = io.template room<i32>(ns); { int i = 0; for (int g = 0; g < ng && i < ns; g++) if (R.g_ctl[g] == 2 || R.g_ctl[g] == 3) sg[i++] = g + 1; } EACH_(s, s_yaw, ns, sg[k] ? R.g_yaw[sg[k] - 1] : 0)
  EACH_(s, p_x, np, middle(R.p_joint[k]).x) EACH_(s, p_z, np, middle(R.p_joint[k]).z) EACH_(s, p_y, np, middle(R.p_joint[k]).y) EACH_(s, s_x, ns, sg[k] ? middle(whose[sg[k] - 1]).x : 0) EACH_(s, s_z, ns, sg[k] ? middle(whose[sg[k] - 1]).z : 0) EACH_(s, s_y, ns, sg[k] ? middle(whose[sg[k] - 1]).y : 0)
  // the lines' points. How many steps of each kind there are is known by now
  auto cols = [&](Cols<IO>& c, const u32* z) { typename IO::Col* C[8] = {&c.m0, &c.a0, &c.b0, &c.m, &c.a, &c.b, &c.y, &c.e}; for (int i = 0; i < 8; i++) { *C[i] = io.col(z[i]); if (io.bad) return false; } return true; };
  auto count = [](u32* z, int n, bool end) { const int m = end ? n - 1 : n; if (m > 1) { z[0]++; z[1]++; z[2]++; z[3] += m - 2; z[4] += m - 2; z[5] += m - 2; z[6] += m - 1; } if (end && n > 1) z[7] += 3; };
  Way* W = io.template room<Way>(nl); At* A = io.template room<At>(nl); { i64 s = 0; u32 z[8] = {}; for (int k = 0; k < nl; k++) { s += R.l_n[k]; count(z, R.l_n[k], false); } io.at = "l_n"; if (s != R.n[G_LP]) return BAD_COUNT;
    { int p = 0; COL_(c, nl, "l_x") COL_(d, nl, "l_z") COL_(e, nl, "l_y") for (int k = 0; k < nl; k++) { if (!R.l_n[k]) { i16 no = 0; io.s(c, no, 0); io.s(d, no, 0); io.s(e, no, 0); continue; } const At m = R.l_from_sq[k] == 4 && R.l_from[k] >= 0 ? middle(R.l_from[k]) : k ? A[k - 1] : At{}; io.s(c, R.l_x[p], m.x); io.s(d, R.l_z[p], m.z); io.s(e, R.l_y[p], m.y); A[k] = {R.l_x[p], R.l_z[p], R.l_y[p]}; p += R.l_n[k]; } }
    Cols<IO> c; io.at = "l_x"; if (!cols(c, z)) return SHORT; int p = 0; for (int k = 0; k < nl; k++) { W[k] = line(io, c, R.l_x + p, R.l_z + p, R.l_y + p, R.l_n[k], A[k], k ? W[k - 1].last : At{}, 0, true, false, 100); p += R.l_n[k]; } }
  auto lane = [&](int sq, int k) { return sq == 4 && k < nl; };
  { i64 s = 0; u32 z[8] = {}; for (int k = 0; k < nt; k++) { s += R.t_n[k]; count(z, R.t_n[k], lane(R.t_to_sq[k], R.t_to[k])); if (R.t_n[k]) z[7] += 3; } io.at = "t_n"; if (s != R.n[G_TP]) return BAD_COUNT; Cols<IO> c; io.at = "t_x"; if (!cols(c, z)) return SHORT;
    int p = 0; for (int k = 0; k < nt; k++) { if (!R.t_n[k]) continue; const bool f = lane(R.t_from_sq[k], R.t_from[k]), t = lane(R.t_to_sq[k], R.t_to[k]); const At a = f ? W[R.t_from[k]].to : middle(R.t_joint[k]); io.s(c.e, R.t_x[p], a.x); io.s(c.e, R.t_z[p], a.z); io.s(c.e, R.t_y[p], a.y);
      line(io, c, R.t_x + p, R.t_z + p, R.t_y + p, R.t_n[k], {R.t_x[p], R.t_z[p], R.t_y[p]}, f ? W[R.t_from[k]].last : At{}, t ? A + R.t_to[k] : 0, true, false, 50); p += R.t_n[k]; } }
  // (walks: each end first, one of those there were already or a new one)
  { i64 s = 0, ends = 0; for (int k = 0; k < nw; k++) { s += R.w_n[k]; ends += R.w_n[k] > 1 ? 2 : R.w_n[k]; } io.at = "w_n"; if (s != R.n[G_WP]) return BAD_COUNT; i32* E = io.template room<i32>((u32)ends); At* N = io.template room<At>((u32)ends); u32 z[8] = {}; int nn = 0, was = 0, i = 0, fresh = 0;
    { COL_(c, ends, "w_x") int p = 0; for (int k = 0; k < nw; k++) { const int n = R.w_n[k]; for (int e = 0; e < (n > 1 ? 2 : n); e++, i++) { E[i] = io.end(c, R, p, e ? n : 1, nn, was); if (E[i] < 0) { E[i] = -1 - nn++; fresh += !e; } else was = E[i]; } count(z, n, n > 1 && E[i - 1] >= 0); p += n; } }
    COL_(x, fresh, "w_x") COL_(q, fresh, "w_z") COL_(y, fresh, "w_y") Cols<IO> c; io.at = "w_x"; if (!cols(c, z)) return SHORT; int p = 0; At a = {}, d = {}; i = 0; for (int k = 0; k < nw; k++) { const int n = R.w_n[k]; if (!n) continue; const int e0 = E[i], e1 = n > 1 ? E[i + 1] : 0; i += n > 1 ? 2 : 1;
      if (e0 < 0) { const At m = R.w_joint[k] >= 0 ? middle(R.w_joint[k]) : a; io.s(x, R.w_x[p], m.x); io.s(q, R.w_z[p], m.z); io.s(y, R.w_y[p], m.y); a = N[-1 - e0] = {R.w_x[p], R.w_z[p], R.w_y[p]}; } else { a = N[e0]; R.w_x[p] = (i16)a.x; R.w_z[p] = (i16)a.z; R.w_y[p] = (i16)a.y; }
      if (n > 1) { const Way w = line(io, c, R.w_x + p, R.w_z + p, R.w_y + p, n, a, d, e1 >= 0 ? N + e1 : 0, false, (R.w_kind[k] & 3) == 2, R.w_kind[k] & 3 ? 100 : 200); d = w.last; if (e1 < 0) N[-1 - e1] = w.to; } p += n; } }
#undef EACH_
#undef COL_
  return OK;
}
// the reader. b: n bytes, unpacked; its arrays are the arena's (azero)
struct In {
  const u8 *p = 0, *e = 0, *low = 0; u32 nwide = 0, iw = 0; bool bad = false; const char* at = "";
  struct Col { const u8* q; };
  template <class T> T* room(u32 n) { return azero<T>(n + 1); }
  Col col(u32 n) { if (n > (u32)(e - p)) { bad = true; return {p}; } const Col c = {p}; p += n; return c; }
  i32 num() { u32 v = 0; for (int k = 0; k < 35; k += 7) { if (p >= e) { bad = true; return 0; } const u32 d = *p++; v |= (d & 127) << k; if (d < 128) return (i32)(v >> 1 ^ (0u - (v & 1))); } bad = true; return 0; }
  i32 get(Col& c) { u32 z = *c.q++; if (z == 255) { if (iw >= nwide) { bad = true; return 0; } z = low[iw] | low[nwide + iw] << 8; iw++; } return (i32)(z >> 1 ^ (0u - (z & 1))); }
  template <class T> void s(Col& c, T& v, i32 want) { v = (T)(want + get(c)); }
  void b(Col& c, u8& v, i32 want) { v = (u8)(want + *c.q++); }
  double kept(i16& v, double d) { if (!(d >= -32768 && d <= 32767)) { d += d > 0 ? -65536 : 65536; if (!(d >= -32768 && d <= 32767)) { bad = true; d = 0; } } v = (i16)d; return d; }
  i32 times(Col& m, i16, i16, double) { return get(m); }
  double step(Col& c, i16& v, double want) { return kept(v, __builtin_floor(want + .5) + get(c)); }
  void o(Col& c, i16& v, i32 want) { const i32 d = get(c); v = (i16)(d ? want + d - (d > 0) : -1); } // (-1: none; else 0 or more)
  void among(Col& c, u16& v, const i32* L, int n, int& was) { const i32 r = (was + get(c)) & 0xffff; if (r < n) { v = (u16)L[r]; was = r; } else v = (u16)(r - n); }
  int end(Col& c, const Raw&, int, int, int nn, int was) { const i32 d = get(c); if (!d) return -1; const int k = was + d - (d > 0); if (k < 0 || k >= nn) { bad = true; return -1; } return k; }
  bool meets(Col& c, Raw& R) {
    const u8* q = c.q; int m = 0, t = 0; for (int j = 0; j < R.n[G_J]; j++) { const int n = R.j_nturns[j], t0 = R.j_turn0[j]; if (!n) continue; if (t0 < t) return false; t = t0 + n; for (int i = 0; i < n; i++) { const int was = m; for (int x = 0; x < n; x++) { if (x == i) continue;
        const int u = i < x ? i : x, v = i < x ? x : i, s = q[u * (2 * n - u - 1) / 2 + v - u - 1]; if (!s) continue; if (s > 4 || m >= R.n[G_M]) return false; R.m_turn[m++] = (u16)((t0 + x) | ((s - 1) >> (i > x) & 1) << 15); } R.t_nmeet[t0 + i] = (u16)(m - was); } q += n * (n - 1) / 2; }
    return m == R.n[G_M];
  }
};
// a whole file into its arrays -> what is wrong with it (at: with which array)
static int unpack(const u8* b, u32 n, Raw& R, const char*& at) {
  at = ""; u32 mark; if (n < 4) return SHORT; __builtin_memcpy(&mark, b, 4); if (mark != FILE_MARK) return BAD_VERSION; In io; io.p = b + 4; io.e = b + n; R.a = io.num(); R.c = io.num(); R.base = io.num(); for (i32& k : R.n) k = io.num(); R.names = io.num(); R.chars = io.num(); R.wide = io.num(); R.flags = io.num(); if (io.bad) return SHORT;
  for (const i32 k : R.n) if (k < 0 || (u32)k > n * 4) return BAD_HEADER; if (R.chars < R.names || R.names < 0 || R.wide < 0 || (R.flags & ~MEETS)) return BAD_HEADER; if ((u64)R.chars + (u64)R.wide * 2 > (u64)(io.e - io.p)) return SHORT;
  R.text = io.room<u8>((u32)R.chars); __builtin_memcpy(R.text, io.p, (u32)R.chars); int z = 0; for (int k = 0; k < R.chars; k++) z += !R.text[k]; if (z != R.names || (R.chars && R.text[R.chars - 1])) return BAD_HEADER; io.p += R.chars; io.nwide = (u32)R.wide; io.e = io.low = io.e - R.wide * 2;
#define ROOM_(name, T, g) R.name = io.room<T>((u32)R.n[g]);
  WAYS_IN(ROOM_)
#undef ROOM_
  if (const int bad = pack(io, R)) { at = io.at; return bad; } if (io.bad) return BAD_COUNT; if (io.p != io.e || io.iw != io.nwide) return BAD_COUNT; return OK;
}
}

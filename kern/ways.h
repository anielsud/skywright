// What drives and walks on New York's new roads, as it is baked with them: one file a square of 400 m (squares.h), beside its ground (docs: src/squares.js).
//   packed   (tools/proto/plan/TRAFFIC_FORMAT.md) a header that names its arrays, then the arrays: lanes, the turns through each junction, walks and
//            crossings, signal posts and stop signs, the streets' names. Arrays not named here are passed over; one that is missing, of another
//            type or too short, or a number that leads nowhere, is an error
//   opened   (open: a stream worker) one block without a pointer in it (Head), every number in the game's units. Lanes and turns are one kind of Line; a turn
//            round at a street's end is made here. How fast each point is driven is worked out here too: slow for a bend, and early enough
//   held     (put, out) in the squares' own table (squares.h Slot::w), by whatever asks; let go of in two steps (out, bury), so that whoever drives or
//            walks on it leaves first
// Lines lead into other squares: a square is told by its number round this one (0..8, 4: this), a line by its number there.
#pragma once
#include "squares.h"
namespace ways {
static const double GO = 18, AMBER = 3, ALL_RED = 2, TURN_S = GO + AMBER + ALL_RED, CLOCK = 4140; // (s; CLOCK: the clock starts again after so many: whole cycles of two groups and of three)
enum { G_L, G_LP, G_N, G_T, G_TP, G_M, G_J, G_G, G_W, G_WP, G_P, G_H, G_S, NG }; // (what a count is of: lanes, their points, what they run on into, turns, their points, what they meet, junctions, arms, walks, their points, posts, heads, signs)
#define WAYS_IN(X) X(l_n, u16, G_L) X(l_width, u8, G_L) X(l_speed, u8, G_L) X(l_class, u8, G_L) X(l_flags, u16, G_L) X(l_ctl, u8, G_L) X(l_group, u8, G_L) X(l_name, u16, G_L) X(l_twin, i16, G_L) \
  X(l_to_sq, u8, G_L) X(l_to, i16, G_L) X(l_to_leg, u8, G_L) X(l_from_sq, u8, G_L) X(l_from, i16, G_L) X(l_from_leg, u8, G_L) X(l_nnext, u8, G_L) X(l_merge_dm, u16, G_L) X(l_split_dm, u16, G_L) X(n_sq, u8, G_N) X(n_lane, u16, G_N) X(l_x, i16, G_LP) X(l_z, i16, G_LP) X(l_y, i16, G_LP) \
  X(t_n, u16, G_T) X(t_joint, u16, G_T) X(t_from_sq, u8, G_T) X(t_from, u16, G_T) X(t_to_sq, u8, G_T) X(t_to, u16, G_T) X(t_kind, u8, G_T) X(t_speed, u8, G_T) X(t_nmeet, u16, G_T) X(m_turn, u16, G_M) X(t_x, i16, G_TP) X(t_z, i16, G_TP) X(t_y, i16, G_TP) \
  X(j_x, i16, G_J) X(j_z, i16, G_J) X(j_y, i16, G_J) X(j_kind, u8, G_J) X(j_groups, u8, G_J) X(j_offset, u16, G_J) X(j_turn0, u16, G_J) X(j_nturns, u16, G_J) X(j_nlegs, u16, G_J) \
  X(g_yaw, i16, G_G) X(g_name, u16, G_G) X(g_class, u8, G_G) X(g_in, u8, G_G) X(g_out, u8, G_G) X(g_group, u8, G_G) X(g_ctl, u8, G_G) X(g_cross, i16, G_G) \
  X(w_n, u16, G_W) X(w_width, u8, G_W) X(w_kind, u8, G_W) X(w_joint, i16, G_W) X(w_leg, u8, G_W) X(w_x, i16, G_WP) X(w_z, i16, G_WP) X(w_y, i16, G_WP) \
  X(p_x, i16, G_P) X(p_z, i16, G_P) X(p_y, i16, G_P) X(p_joint, u16, G_P) X(p_nheads, u8, G_P) X(h_yaw, i16, G_H) X(h_group, u8, G_H) X(h_leg, u8, G_H) X(s_x, i16, G_S) X(s_z, i16, G_S) X(s_y, i16, G_S) X(s_yaw, i16, G_S) X(s_kind, u8, G_S)
enum { STREET_END = 1, MAP_END = 2, SIGNS_END = 3 };                   // (why a lane leads to nothing, or starts from it)
enum { F_BRIDGE = 1, F_TUNNEL = 2, F_ONEWAY = 4, F_OPEN = 8, F_BAR = 16, F_DEAD = 1 << 11, F_GIVES = 1 << 12, F_NARROW = 1 << 13 }; // (l_flags; bits 5-7 why it starts from nothing, 8-10 why it leads to nothing. DEAD: leads only to a dead end; GIVES: to those of the lane it runs together with; NARROW: one car wide for both ways. Bits not named here mean nothing to this game)
enum { C_ON, C_SIGNAL, C_STOP, C_GIVE };                              // (l_ctl)
enum { J_FREE, J_SIGNALS, J_ALL, J_SIDE, J_CIRCLE };                  // (j_kind)
struct P3 { i16 x, z, y; u16 v; float s; };                           // (cm from the square's middle and over its base; v: how fast here, cm/s; s: how far along, m)
// a lane, or a turn (its joint, and its arms: legs). to, from: the junction a lane ends at and comes out of, or the lane a turn leads onto and comes from
struct Line { i32 at; u16 n, flags; float len, speed; i16 to, from, joint, twin, sib; u16 name; u8 toSq, fromSq, toLeg, fromLeg, cls, ctl, group, kind; i32 next; u16 nnext, hold, merge, split; }; // (merge, split: 0.1 m before its end, after its start, that two cars side by side on it and on the lane it runs together with, parts from, would touch; next, nnext: a lane's rows of Next, or a turn's of meets; sib: another lane here that runs into the same one, round in a ring; hold: cm before a turn's end where a car waits for people on the crossing there; kind: a turn's, format's t_kind)
struct Next { u16 line; u8 sq, pad; };
struct Joint { float x, z, y, off; u8 kind, groups; u16 turn, nturn, leg, nleg, pad; };
struct Arm { float yaw; u16 name; i16 cross; u8 cls, in, out, group, ctl, pad[3]; };
struct Walk { i32 at; u16 n; i16 joint; float len, width; u8 kind, leg, marked, pad; }; // (kind: 0 a sidewalk, 1 a corner, 2 over a road, 3 a refuge; marked: a stop bar is drawn before it)
struct Post { float x, z, y; i16 joint; u16 head, n, pad; }; struct Lamp { float yaw; u8 group, leg, pad[2]; }; struct Sign { float x, z, y, yaw; i32 kind; };
struct Head {
  u32 mark, bytes; i32 a, c; double x, z, y; i32 nl, nt, nj, ng, nw, np, nh, ns, nn, nm, nname, npt; // (x, z, y: what its points are from, m; nt: its turns, those round at an end last)
  u32 line, pt, next, meet, joint, arm, walk, post, lamp, sign, nameAt, text, busy;           // (where each lies; line: lanes, then turns; busy: a crossing's, a float: for how long after its people may go some are on it, written by whoever puts them there)
  u32 uid;
  template <class T> T* of(u32 o) const { return (T*)((u8*)this + o); }
  const Line& ln(int i) const { return of<Line>(line)[i]; } const Joint& jt(int i) const { return of<Joint>(joint)[i]; } const Arm& am(int i) const { return of<Arm>(arm)[i]; } const Walk& wk(int i) const { return of<Walk>(walk)[i]; }
  double px(const P3& p) const { return x + p.x / 100.0; } double pz(const P3& p) const { return z + p.z / 100.0; } double py(const P3& p) const { return y + p.y / 100.0; }
};
static const u32 MARK = 0x31594157;
enum Err { OK, SHORT, BAD_HEADER, BAD_VERSION, BAD_SQUARE, MISSING, BAD_COUNT, BAD_LINK, BAD_POINTS, NERR };
static int err; static const char* errAt; // (errAt: which array)

// ---- the header: as much JSON as it is written in
struct Text {
  const u8 *p, *e; bool bad = false;
  void gap() { while (p < e && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }
  bool is(char c) { gap(); if (p < e && *p == c) { p++; return true; } return false; }
  void need(char c) { if (!is(c)) bad = true; }
  double num() { gap(); double s = 1, v = 0; if (p < e && *p == '-') { s = -1; p++; } const u8* q = p; while (p < e && *p >= '0' && *p <= '9') v = v * 10 + (*p++ - '0'); if (p == q || p - q > 15) bad = true; return s * v; }
  // a string, as UTF-8 into o (0: passed over) -> its length
  int str(Vec<u8>* o) {
    need('"'); int n = 0; auto put = [&](u32 c) { n++; if (o) o->push((u8)c); }; while (!bad) { if (p >= e) { bad = true; break; } u32 c = *p++; if (c == '"') return n; if (c != '\\') { put(c); continue; } if (p >= e) { bad = true; break; } c = *p++;
      if (c != 'u') { put(c == 'n' ? '\n' : c == 't' ? '\t' : c); continue; } if (e - p < 4) { bad = true; break; } u32 v = 0; for (int k = 0; k < 4; k++) { const u8 d = *p++, h = d | 32; const int w = d >= '0' && d <= '9' ? d - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : -1; if (w < 0) bad = true; v = v * 16 + (w & 15); }
      if (v < 0x80) put(v); else if (v < 0x800) { put(0xc0 | v >> 6); put(0x80 | (v & 63)); } else { put(0xe0 | v >> 12); put(0x80 | (v >> 6 & 63)); put(0x80 | (v & 63)); } }
    return n;
  }
  void skip(int deep = 0) { gap(); if (p >= e || deep > 8) { bad = true; return; } if (*p == '"') { str(0); return; } if (*p == '{' || *p == '[') { const char z = *p++ == '{' ? '}' : ']'; if (is(z)) return; do { skip(deep + 1); if (z == '}') { need(':'); skip(deep + 1); } } while (!bad && is(',')); need(z); return; } while (p < e && *p != ',' && *p != '}' && *p != ']') p++; }
};
static inline bool same(const u8* a, int n, const char* b) { int k = 0; while (k < n && b[k] && a[k] == (u8)b[k]) k++; return k == n && !b[k]; }
template <class T> struct TypeOf; template <> struct TypeOf<u8> { static constexpr const char* N = "u8"; }; template <> struct TypeOf<u16> { static constexpr const char* N = "u16"; }; template <> struct TypeOf<i16> { static constexpr const char* N = "i16"; };
static int fail(int e, const char* at = "") { err = e; errAt = at; return 0; }

#define FIELD_(n, t, g) const t* n;
struct Raw { WAYS_IN(FIELD_) i32 n[NG]; };
#undef FIELD_
// a run of lines' points: steps of whole cm added up. how: 0 a lane's, 1 a turn's, 2 a walk's. vmax: m/s
static bool points(const i16* X, const i16* Z, const i16* Y, int n, P3* o, double vmax, bool drive) {
  i32 x = 0, z = 0, y = 0; double s = 0; for (int k = 0; k < n; k++) {
    const i32 px = x, pz = z, py = y; x += X[k]; z += Z[k]; y += Y[k]; if (x > 32767 || x < -32768 || z > 32767 || z < -32768 || y > 32767 || y < -32768) return false;
    if (k) s += hyp3(x - px, y - py, z - pz) / 100; o[k] = {(i16)x, (i16)z, (i16)y, 0, (float)s};
  }
  if (!drive) return true; const double SIDE_G = 2.2, SLOW = 1.8; // (m/s2: what is felt in a bend; how hard one brakes for it)
  for (int k = 0; k < n; k++) { double v = vmax; if (k && k + 1 < n) { const double ax = o[k].x - o[k - 1].x, az = o[k].z - o[k - 1].z, bx = o[k + 1].x - o[k].x, bz = o[k + 1].z - o[k].z, la = hyp2(ax, az), lb = hyp2(bx, bz);
      if (la > 0 && lb > 0) { const double c = clampd((ax * bx + az * bz) / (la * lb), -1, 1), turn = sq(hi(0, 2 - 2 * c)); if (turn > .01) v = lo(v, hi(2, sq(SIDE_G * lo(8, (la + lb) / 200) / turn))); } } o[k].v = (u16)jround(v * 100); }
  for (int k = n - 2; k >= 0; k--) { const double w = o[k + 1].v / 100.0; o[k].v = (u16)lo(o[k].v, sq(w * w + 2 * SLOW * (o[k + 1].s - o[k].s)) * 100); } return true;
}
static Head* open(const u8* b, u32 n, int a, int c) {
  err = OK; errAt = ""; u32 hn; if (n < 4) { fail(SHORT); return 0; } memcpy(&hn, b, 4); if (hn > n - 4) { fail(SHORT); return 0; }
  Raw R; memset(&R, 0, sizeof R); for (i32& k : R.n) k = -1; Text J = {b + 4, b + 4 + hn}; Vec<u8> text; Vec<i32> nameAt; nameAt.push(0); double ver = -1, sa = INF, sc = INF, base = INF; u64 at = 4 + (u64)hn; bool parts = false;
  J.need('{'); do {
    J.gap(); const u8* k = J.p + 1; const int m = J.str(0); J.need(':'); if (J.bad) break;
    if (same(k, m, "traffic")) { ver = J.num(); if (!J.bad && ver != 1) { fail(BAD_VERSION); return 0; } } else if (same(k, m, "square")) { J.need('['); sa = J.num(); J.need(','); sc = J.num(); J.need(']'); } else if (same(k, m, "base")) base = J.num();
    else if (same(k, m, "names")) { J.need('['); if (!J.is(']')) { do { J.str(&text); nameAt.push(text.n); } while (!J.bad && J.is(',')); J.need(']'); } }
    else if (same(k, m, "parts")) {
      parts = true; J.need('{'); if (!J.is('}')) { do {
        J.gap(); const u8* q = J.p + 1; const int l = J.str(0); J.need(':'); J.need('['); J.gap(); const u8* t = J.p + 1; const int tl = J.str(0); J.need(','); const double cn = J.num(); J.need(']'); if (J.bad || cn < 0 || cn > 1 << 24) { J.bad = true; break; }
        const int z = same(t, tl, "u8") || same(t, tl, "i8") ? 1 : same(t, tl, "u16") || same(t, tl, "i16") ? 2 : same(t, tl, "u32") || same(t, tl, "i32") || same(t, tl, "f32") ? 4 : 0; if (!z) { J.bad = true; break; }
        const u64 len = ((u64)cn * z + 3) & ~3ull; if (at + (u64)cn * z > n) { fail(SHORT); return 0; }
#define TAKE_(name, T, g) if (same(q, l, #name)) { if (!same(t, tl, TypeOf<T>::N)) { fail(BAD_COUNT, #name); return 0; } if (R.n[g] >= 0 && R.n[g] != (i32)cn) { fail(BAD_COUNT, #name); return 0; } R.n[g] = (i32)cn; T* w = anew<T>((u32)cn + 1); memcpy(w, b + at, (u32)cn * sizeof(T)); w[(u32)cn] = 0; R.name = w; } else
        WAYS_IN(TAKE_) {}
#undef TAKE_
        at += len; } while (J.is(',')); J.need('}'); }
    } else J.skip();
  } while (!J.bad && J.is(',')); J.need('}');
  if (J.bad || ver < 0 || !parts || base == INF) { fail(BAD_HEADER); return 0; } if (sa != a || sc != c) { fail(BAD_SQUARE); return 0; }
#define THERE_(name, T, g) if (!R.name) { fail(MISSING, #name); return 0; }
  WAYS_IN(THERE_)
#undef THERE_
  const int nl = R.n[G_L], nt0 = R.n[G_T], nj = R.n[G_J], ng = R.n[G_G], nw = R.n[G_W], nname = nameAt.n - 1;
  auto sum = [](const auto* v, int m) { i64 s = 0; for (int k = 0; k < m; k++) s += v[k]; return s; };
  if (sum(R.l_n, nl) != R.n[G_LP]) return (fail(BAD_COUNT, "l_n"), nullptr); if (sum(R.l_nnext, nl) != R.n[G_N]) return (fail(BAD_COUNT, "l_nnext"), nullptr); if (sum(R.t_n, nt0) != R.n[G_TP]) return (fail(BAD_COUNT, "t_n"), nullptr); if (sum(R.t_nmeet, nt0) != R.n[G_M]) return (fail(BAD_COUNT, "t_nmeet"), nullptr);
  if (sum(R.w_n, nw) != R.n[G_WP]) return (fail(BAD_COUNT, "w_n"), nullptr); if (sum(R.j_nlegs, nj) != ng) return (fail(BAD_COUNT, "j_nlegs"), nullptr); if (sum(R.p_nheads, R.n[G_P]) != R.n[G_H]) return (fail(BAD_COUNT, "p_nheads"), nullptr); if (nl + nt0 > 30000) return (fail(BAD_COUNT, "lanes"), nullptr);
  // what leads where, as far as this square can tell (into another one: when both are in, by whoever follows it)
  auto link = [&](int v, int m) { return v >= 0 && v < m; };
  for (int k = 0; k < nl; k++) {
    if (R.l_n[k] < 2) return (fail(BAD_POINTS, "l_n"), nullptr); if (R.l_twin[k] >= nl || R.l_twin[k] < -1) return (fail(BAD_LINK, "l_twin"), nullptr); if (R.l_to_sq[k] > 8 && R.l_to[k] >= 0) return (fail(BAD_LINK, "l_to_sq"), nullptr); if (R.l_from_sq[k] > 8 && R.l_from[k] >= 0) return (fail(BAD_LINK, "l_from_sq"), nullptr);
    if (R.l_to[k] >= 0 && R.l_to_sq[k] == 4 && !link(R.l_to[k], nj)) return (fail(BAD_LINK, "l_to"), nullptr); if (R.l_from[k] >= 0 && R.l_from_sq[k] == 4 && !link(R.l_from[k], nj)) return (fail(BAD_LINK, "l_from"), nullptr); if (R.l_name[k] >= nname) return (fail(BAD_LINK, "l_name"), nullptr);
  }
  for (int k = 0; k < R.n[G_N]; k++) if (R.n_sq[k] > 8 || (R.n_sq[k] == 4 && R.n_lane[k] >= nl)) return (fail(BAD_LINK, "n_lane"), nullptr);
  for (int k = 0; k < nt0; k++) { if (R.t_n[k] < 2) return (fail(BAD_POINTS, "t_n"), nullptr); if (R.t_joint[k] >= nj) return (fail(BAD_LINK, "t_joint"), nullptr); if (R.t_from_sq[k] > 8 || (R.t_from_sq[k] == 4 && R.t_from[k] >= nl)) return (fail(BAD_LINK, "t_from"), nullptr); if (R.t_to_sq[k] > 8 || (R.t_to_sq[k] == 4 && R.t_to[k] >= nl)) return (fail(BAD_LINK, "t_to"), nullptr); }
  for (int k = 0; k < R.n[G_M]; k++) if ((R.m_turn[k] & 0x7fff) >= nt0) return (fail(BAD_LINK, "m_turn"), nullptr);
  for (int k = 0; k < nj; k++) { if (R.j_turn0[k] + R.j_nturns[k] > nt0) return (fail(BAD_LINK, "j_turn0"), nullptr); if (R.j_kind[k] == J_SIGNALS && (R.j_groups[k] < 2 || R.j_groups[k] > 3)) return (fail(BAD_LINK, "j_groups"), nullptr); }
  for (int k = 0; k < ng; k++) if (R.g_cross[k] >= nw || R.g_cross[k] < -1 || R.g_name[k] >= nname) return (fail(BAD_LINK, "g_cross"), nullptr);
  for (int k = 0; k < nw; k++) if (R.w_n[k] < 1 || R.w_joint[k] >= nj) return (fail(BAD_LINK, "w_joint"), nullptr); for (int k = 0; k < R.n[G_P]; k++) if (R.p_joint[k] >= nj) return (fail(BAD_LINK, "p_joint"), nullptr);
  // a turn round for each lane whose street ends with a way back beside it
  static const int ROUND = 9; int nu = 0; for (int k = 0; k < nl; k++) nu += (R.l_flags[k] >> 8 & 7) == STREET_END && R.l_twin[k] >= 0 && !R.l_nnext[k] && R.l_to[k] < 0; const int nt = nt0 + nu, npt = R.n[G_LP] + R.n[G_TP] + nu * ROUND + R.n[G_WP];
  Head h = {}; h.mark = MARK; h.a = a; h.c = c; h.x = a * squares::SIDE_M + squares::SIDE_M / 2; h.z = c * squares::SIDE_M + squares::SIDE_M / 2; h.y = base / 100; h.nl = nl; h.nt = nt; h.nj = nj; h.ng = ng; h.nw = nw; h.np = R.n[G_P]; h.nh = R.n[G_H]; h.ns = R.n[G_S]; h.nn = R.n[G_N]; h.nm = R.n[G_M]; h.nname = nname; h.npt = npt;
  u32 end = (sizeof(Head) + 15) & ~15u; auto room = [&](u32 z) { const u32 p = end; end = (end + z + 15) & ~15u; return p; };
  h.line = room((nl + nt) * sizeof(Line)); h.pt = room(npt * sizeof(P3)); h.next = room(h.nn * sizeof(Next)); h.meet = room(h.nm * 2); h.joint = room(nj * sizeof(Joint)); h.arm = room(ng * sizeof(Arm)); h.walk = room(nw * sizeof(Walk)); h.post = room(h.np * sizeof(Post)); h.lamp = room(h.nh * sizeof(Lamp)); h.sign = room(h.ns * sizeof(Sign)); h.nameAt = room((nname + 1) * 4); h.text = room(text.n + 1); h.busy = room(nw * 4); h.bytes = end;
  Head* H = (Head*)azero<u8>(end); *H = h; Line* L = H->of<Line>(h.line); P3* P = H->of<P3>(h.pt); int at_ = 0, p0 = 0; i32 nx = 0;
  Next* N = H->of<Next>(h.next); for (int k = 0; k < h.nn; k++) N[k] = {R.n_lane[k], R.n_sq[k], 0};
  for (int k = 0; k < nl; k++) {
    Line& q = L[k]; q.at = at_; q.n = R.l_n[k]; q.flags = R.l_flags[k]; q.speed = R.l_speed[k] * .2f; q.to = R.l_to[k]; q.from = R.l_from[k]; q.joint = -1; q.twin = R.l_twin[k]; q.sib = -1; q.name = R.l_name[k]; q.toSq = R.l_to_sq[k]; q.fromSq = R.l_from_sq[k]; q.toLeg = R.l_to_leg[k]; q.fromLeg = R.l_from_leg[k]; q.cls = R.l_class[k]; q.ctl = R.l_ctl[k]; q.group = R.l_group[k]; q.next = nx; q.nnext = R.l_nnext[k]; q.merge = R.l_merge_dm[k]; q.split = R.l_split_dm[k]; nx += q.nnext;
    if (!(q.speed > 0)) return (fail(BAD_POINTS, "l_speed"), nullptr); if (!points(R.l_x + p0, R.l_z + p0, R.l_y + p0, q.n, P + at_, q.speed, true)) return (fail(BAD_POINTS, "l_x"), nullptr); at_ += q.n; p0 += q.n; q.len = P[at_ - 1].s;
  }
  // (lanes that run into the same one)
  for (int k = 0; k < nl; k++) if (L[k].sib < 0 && L[k].nnext) { int last = k; const Next& u = N[L[k].next]; for (int j = k + 1; j < nl; j++) if (L[j].nnext && L[j].sib < 0 && N[L[j].next].line == u.line && N[L[j].next].sq == u.sq) { L[last].sib = (i16)j; last = j; } if (last != k) L[last].sib = (i16)k; }
  p0 = 0; i32 mt = 0; for (int k = 0; k < nt0; k++) {
    Line& q = L[nl + k]; q.at = at_; q.n = R.t_n[k]; q.speed = R.t_speed[k] * .2f; q.joint = (i16)R.t_joint[k]; q.to = (i16)R.t_to[k]; q.toSq = R.t_to_sq[k]; q.from = (i16)R.t_from[k]; q.fromSq = R.t_from_sq[k]; q.kind = R.t_kind[k]; q.twin = q.sib = -1; q.group = q.toLeg = q.fromLeg = 255; q.next = mt; q.nnext = R.t_nmeet[k]; mt += q.nnext;
    if (!(q.speed > 0)) return (fail(BAD_POINTS, "t_speed"), nullptr); if (!points(R.t_x + p0, R.t_z + p0, R.t_y + p0, q.n, P + at_, q.speed, true)) return (fail(BAD_POINTS, "t_x"), nullptr); at_ += q.n; p0 += q.n; q.len = P[at_ - 1].s;
  }
  memcpy(H->of<u16>(h.meet), R.m_turn, h.nm * 2);
  for (int k = 0, u = nl + nt0; k < nl; k++) if ((L[k].flags >> 8 & 7) == STREET_END && L[k].twin >= 0 && !L[k].nnext && L[k].to < 0) { // (half a circle from its end to the other way's start)
    const P3 &e = P[L[k].at + L[k].n - 1], &d = P[L[k].at + L[k].n - 2], &s = P[L[L[k].twin].at]; const double l = hi(1, hyp2(e.x - d.x, e.z - d.z)), fx = (e.x - d.x) / l, fz = (e.z - d.z) / l, mx = (e.x + s.x) / 2.0, mz = (e.z + s.z) / 2.0, r = hyp2(s.x - e.x, s.z - e.z) / 2; i16 X[ROUND], Z[ROUND], Y[ROUND]; i32 ox = 0, oz = 0, oy = 0;
    for (int i = 0; i < ROUND; i++) { const double c1 = 1 - 2 * smooth(0, 1, (double)i / (ROUND - 1)), s1 = sq(hi(0, 1 - c1 * c1)); const i32 x = (i32)jround(mx + (e.x - mx) * c1 + fx * r * s1), z = (i32)jround(mz + (e.z - mz) * c1 + fz * r * s1), y = (i32)jround(e.y + (s.y - e.y) * (1 - c1) / 2); X[i] = (i16)(x - ox); Z[i] = (i16)(z - oz); Y[i] = (i16)(y - oy); ox = x; oz = z; oy = y; }
    Line& q = L[u++]; q.at = at_; q.n = ROUND; q.speed = 2.5f; q.joint = -1; q.to = L[k].twin; q.toSq = q.fromSq = 4; q.from = (i16)k; q.kind = 3; q.twin = q.sib = -1; q.group = q.toLeg = q.fromLeg = 255; if (!points(X, Z, Y, ROUND, P + at_, 2.5, true)) return (fail(BAD_POINTS, "l_twin"), nullptr); at_ += ROUND; q.len = P[at_ - 1].s;
  }
  Joint* J_ = H->of<Joint>(h.joint); int leg = 0; for (int k = 0; k < nj; k++) { J_[k] = {(float)(h.x + R.j_x[k] / 100.0), (float)(h.z + R.j_z[k] / 100.0), (float)(h.y + R.j_y[k] / 100.0), R.j_offset[k] / 100.f, R.j_kind[k], R.j_groups[k], R.j_turn0[k], R.j_nturns[k], (u16)leg, R.j_nlegs[k], 0}; leg += R.j_nlegs[k]; }
  Arm* A = H->of<Arm>(h.arm); for (int k = 0; k < ng; k++) A[k] = {R.g_yaw[k] / 100.f, R.g_name[k], R.g_cross[k], R.g_class[k], R.g_in[k], R.g_out[k], R.g_group[k], R.g_ctl[k], {}};
  Walk* W = H->of<Walk>(h.walk); p0 = 0; for (int k = 0; k < nw; k++) { Walk& w = W[k]; w = {at_, R.w_n[k], R.w_joint[k], 0, R.w_width[k] * .02f, (u8)(R.w_kind[k] & 3), R.w_leg[k], (u8)(R.w_kind[k] >> 2 & 1), 0}; if (!points(R.w_x + p0, R.w_z + p0, R.w_y + p0, w.n, P + at_, 0, false)) return (fail(BAD_POINTS, "w_x"), nullptr); at_ += w.n; p0 += w.n; w.len = P[at_ - 1].s; }
  // where a turn waits for the people on the crossing it leaves by: short of that crossing's line
  for (int k = 0; k < nt0; k++) { Line& q = L[nl + k]; if (q.toSq != 4) continue; const int g = L[q.to].fromLeg; const Joint& j = J_[q.joint]; if (L[q.to].from != q.joint || L[q.to].fromSq != 4 || g >= j.nleg) continue; q.toLeg = (u8)g; const int w = A[j.leg + g].cross; if (w < 0) continue; const P3 *B = P + W[w].at, &b0 = B[0], &b1 = B[W[w].n - 1], *T = P + q.at;
    for (int i = q.n - 1; i > 0 && !q.hold; i--) { const double ax = T[i - 1].x, az = T[i - 1].z, dx = T[i].x - ax, dz = T[i].z - az, ex = b1.x - b0.x, ez = b1.z - b0.z, den = dx * ez - dz * ex; if (den == 0) continue; const double t = ((b0.x - ax) * ez - (b0.z - az) * ex) / den, s = ((b0.x - ax) * dz - (b0.z - az) * dx) / den; if (t >= 0 && t <= 1 && s >= -.1 && s <= 1.1) q.hold = (u16)lo(65000, (q.len - (T[i - 1].s + (T[i].s - T[i - 1].s) * t)) * 100 + 210); } }
  Post* O_ = H->of<Post>(h.post); int hd = 0; for (int k = 0; k < h.np; k++) { O_[k] = {(float)(h.x + R.p_x[k] / 100.0), (float)(h.z + R.p_z[k] / 100.0), (float)(h.y + R.p_y[k] / 100.0), (i16)R.p_joint[k], (u16)hd, R.p_nheads[k], 0}; hd += R.p_nheads[k]; }
  Lamp* M = H->of<Lamp>(h.lamp); for (int k = 0; k < h.nh; k++) M[k] = {R.h_yaw[k] / 100.f, R.h_group[k], R.h_leg[k], {}}; Sign* S = H->of<Sign>(h.sign); for (int k = 0; k < h.ns; k++) S[k] = {(float)(h.x + R.s_x[k] / 100.0), (float)(h.z + R.s_z[k] / 100.0), (float)(h.y + R.s_y[k] / 100.0), R.s_yaw[k] / 100.f, R.s_kind[k]};
  memcpy(H->of<i32>(h.nameAt), nameAt.p, nameAt.n * 4); if (text.n) memcpy(H->of<u8>(h.text), text.p, text.n); return H;
}

// ---- held
static bool put(Head* h) { squares::Slot* s = h->mark == MARK ? squares::slot(h->a, h->c) : 0; if (!s || !s->is || !(s->is & 2)) return false; if (s->w) squares::unway(*s); s->w = h; h->uid = (u32)++MAP.wayed; return true; }
static inline Head* at(int a, int c) { const squares::Slot* s = squares::slot(a, c); return s ? (Head*)s->w : 0; }
static inline Head* over(double x, double z) { const squares::Slot* s = squares::slotAt(x, z); return s ? (Head*)s->w : 0; }
// ---- the signals. T: the clock (0 to CLOCK). 0 red, 1 amber, 2 green; left: how much longer
static int light(const Joint& j, int g, double T, double* left = 0) {
  if (j.kind != J_SIGNALS || g >= j.groups) return 2; const double cyc = TURN_S * j.groups; double p = T + j.off - TURN_S * g; p -= cyc * fl(p / cyc); const int s = p < GO ? 2 : p < GO + AMBER ? 1 : 0; if (left) *left = (s == 2 ? GO : s == 1 ? GO + AMBER : cyc) - p; return s;
}
// People go over an arm once in `every` seconds, together: at signals as its own traffic is held (WAIT s after), elsewhere at a time of the crossing's own. How long ago they last
// might (0 to every)
static const double WAIT = 1.2;
// the nearest place to start from: on a lane that says it has a straight, level stretch of 60 m (F_OPEN), at that stretch's far end -> o: x, y, z, along x, z, how far off
static bool start(double x, double z, double* o) {
  const double RUN = 60; double best = 700; for (int q = 0; q < MAP.na * MAP.nc; q++) { const Head* h = (const Head*)MAP.s[q].w; if (!h || hyp2(h->x - x, h->z - z) > best + 283) continue;
    for (int i = 0; i < h->nl; i++) { const Line& L = h->ln(i); if (!(L.flags & F_OPEN) || L.cls % 10 < 3) continue; const P3* p = h->of<P3>(h->pt) + L.at;
      for (int a = 0; a + 1 < L.n; a++) { const double ux = p[a + 1].x - p[a].x, uz = p[a + 1].z - p[a].z, ul = hyp2(ux, uz); if (!(ul > 0)) continue; int b = a + 1; for (; b + 1 < L.n; b++) { const double vx = p[b + 1].x - p[a].x, vz = p[b + 1].z - p[a].z, l = hyp2(vx, vz); if (ab(ux * vz - uz * vx) / ul > 40 || ux * vx + uz * vz < .999 * ul * l) break; }
        const double s = p[b].s - p[a].s; if (s < RUN || ab(p[b].y - p[a].y) > s * 6) continue; const double t = lo(s - 8, RUN + 10) / s, X = h->px(p[a]) + (p[b].x - p[a].x) * t / 100, Z = h->pz(p[a]) + (p[b].z - p[a].z) * t / 100, d = hyp2(X - x, Z - z), l = hyp2(p[b].x - p[a].x, p[b].z - p[a].z); if (d >= best) continue;
        best = d; o[0] = X; o[1] = h->py(p[a]) + (p[b].y - p[a].y) * t / 100; o[2] = Z; o[3] = (p[b].x - p[a].x) / l; o[4] = (p[b].z - p[a].z) / l; o[5] = d; } } }
  return best < 700;
}
// the lanes nearest (x, z), nearest first, within 200 m -> o: how far, class, flags of each; how many
static int near(double x, double z, double* o, int most) {
  int n = 0; for (int q = 0; q < MAP.na * MAP.nc; q++) { const Head* h = (const Head*)MAP.s[q].w; if (!h || hyp2(h->x - x, h->z - z) > 483) continue;
    for (int i = 0; i < h->nl; i++) { const Line& L = h->ln(i); const P3* p = h->of<P3>(h->pt) + L.at; double d = 200; for (int k = 0; k + 1 < L.n; k++) { const double ax = h->px(p[k]) - x, az = h->pz(p[k]) - z, ex = h->px(p[k + 1]) - x - ax, ez = h->pz(p[k + 1]) - z - az, l = ex * ex + ez * ez, t = l > 0 ? clampd(-(ax * ex + az * ez) / l, 0, 1) : 0; d = lo(d, hyp2(ax + ex * t, az + ez * t)); }
      if (d >= 200 || (n == most && d >= o[(n - 1) * 3])) continue; int k = n < most ? n++ : n - 1; for (; k > 0 && o[(k - 1) * 3] > d; k--) for (int e = 0; e < 3; e++) o[k * 3 + e] = o[(k - 1) * 3 + e]; o[k * 3] = d; o[k * 3 + 1] = L.cls; o[k * 3 + 2] = L.flags; } }
  return n;
}
static double every(const Joint& j) { return j.kind == J_SIGNALS ? TURN_S * j.groups : 69; }
static double since(const Head& h, int walk, double T) {
  const Walk& w = h.wk(walk); const Joint* j = w.joint >= 0 ? &h.jt(w.joint) : 0; const double e = j ? every(*j) : 69; double t; if (j && j->kind == J_SIGNALS && w.leg < j->nleg) t = T + j->off - TURN_S * h.am(j->leg + w.leg).group - GO - AMBER - WAIT; else t = T + ((u32)(h.a * 73856093) ^ (u32)(h.c * 19349663) ^ (u32)(walk * 83492791)) % 6900 / 100.0;
  return t - e * fl(t / e);
}
// are there people on it? soon: or will there be, so many seconds on
static bool crossed(const Head& h, int walk, double T, double soon = 0) { const float b = h.of<float>(h.busy)[walk]; if (!(b > 0)) return false; const Walk& w = h.wk(walk); const double s = since(h, walk, T); return s < b || s > (w.joint >= 0 ? every(h.jt(w.joint)) : 69) - soon; }
}

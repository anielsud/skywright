// The old roads' lanes as the traffic drives them (src/roadLanes.js hands the network's columns over once; tools/test/ref/setting/ has the JavaScript this was): a lane's points made the
// first time a car, a turn or a choice needs them; where a road's end leads; a lane at random, anywhere or some way from the camera; the heights baked for them; and what a piece of the baked
// layout does to them when it comes in. A road is cut at its junctions into pieces, a piece has a lane each way it may be driven, on the driver's right.
//   A lane has two numbers: the graph's (New York has 148,000, of which a flight's cars meet a few thousand) and, once made, the street's (traffic.h Lane): num gives the second for the first.
//   One run of chance (Street::run) is drawn from by the setting up, the choices here and where cars are put down, in the order they come: every draw is where it was.
//   What only the page has is asked for (traffic.h Q_*): a stretch of road's points (the network's module holds them), and the baked layout's surface where it is in.
#pragma once
#include "traffic.h"
#include "noise.h"
namespace game {
static const int NO_ADD = 255, NODE_NONE = -32768; // (src/laneBake.js: a segment not baked, a node without a height)
struct RoadIs { double width; i32 oneway, kind; }; enum { ON_HIGHWAY, ON_MAIN, ON_STREET, ON_OTHER };
// what a lane of the graph keeps beside its row: its number there; the node it ends at, on its road's own line; whether its two ends are on a deck; each point's road point (-1: one the bake added)
struct Tip { i32 g; double x, y, z; u8 deck0, deck1; i32* vi; };
struct Baked { u8* mem; const i16 *dy, *ey, *nd; const u8* sg; const u16* et; i32 *po, *eo; }; // (src/laneBake.js has the file's layout; po, eo: a lane's first point and first added point)
struct Graph {
  i32 n, top, slots, nr, nRoads, x0, z0, W, H, made, room; double total; // (made: how many of them are the street's too)
  i32 *road, *a, *b, *piece, *from, *to, *os, *ol, *cs, *cat, *of; u8 *fwd, *no; u16* deg; double *cum, *len, *sx, *sz; i8* light; RoadIs* is; // (os, ol: the lanes leaving a node; cs, cat: those by the 400 m square they start in; sx, sz: where; of: a road's kind of road; light: its group at the signal it arrives at)
  i32 *key, nKey; double* off; // (the signals' nodes, and each one's place in the cycle)
  i32 *hk, *hv; double* tmp; i32 nTmp; Baked bk; // (hk, hv: num)
  int slot(int k) const { return k >= 0 ? k : top - k; }
  int degOf(int k) const { return deg[slot(k)]; }
  int rev(int i) const { return i + 1 < n && piece[i + 1] == piece[i] ? i + 1 : i && piece[i - 1] == piece[i] ? i - 1 : -1; }
  const RoadIs& roadOf(int i) const { return is[of[road[i]]]; }
  i32 num(int i) const { if (!room) return -1; for (u32 k = (u32)i * 2654435761u & (u32)(room - 1);; k = (k + 1) & (u32)(room - 1)) { if (hk[k] == i) return hv[k]; if (hk[k] < 0) return -1; } }
  void put(int i, int v) {
    if (made * 2 >= room) { const int r = room ? room * 2 : 1024; i32 *k0 = hk, *v0 = hv; const int was = room; { AtHome s; hk = (i32*)halloc(r * 4); hv = (i32*)halloc(r * 4); } memset(hk, 255, r * 4); room = r; made = 0; for (int k = 0; k < was; k++) if (k0[k] >= 0) put(k0[k], v0[k]); hfree(k0); hfree(v0); }
    u32 k = (u32)i * 2654435761u & (u32)(room - 1); while (hk[k] >= 0) k = (k + 1) & (u32)(room - 1); hk[k] = i; hv[k] = v; made++;
  }
  void unbake() { hfree(bk.mem); hfree(bk.po); hfree(bk.eo); bk = {}; }
  void free() { void* all[] = {road, a, b, piece, from, to, os, ol, cs, cat, of, fwd, no, deg, cum, len, sx, sz, light, is, key, off, hk, hv, tmp}; for (void* p : all) hfree(p); unbake(); hfree(this); }
  // only the lanes that touch no square of the new roads are driven on -> how much of all there is, 0 to 1. x1, z1: where each ends (gone: each lane's answer, for a test that has no squares)
  double only(const double* x1, const double* z1, const u8* gone) {
    if (!no) { AtHome s; no = (u8*)halloc(n + 1); } double acc = 0; const double was = total;
    for (int i = 0; i < n; i++) { no[i] = gone ? gone[i] : squares::brings(2, sx[i], sz[i]) || squares::brings(2, x1[i], z1[i]); if (!no[i]) acc += len[i]; cum[i] = acc; } total = acc; return was > 0 ? acc / was : 0;
  }
  // is there one of those within r of a place, to a 400 m cell?
  bool left(double x, double z, double r) const {
    const auto at = [](double v) { return (int)fl(v / 400); }; const int u1 = (int)lo(W - 1, at(x + r) - x0), v1 = (int)lo(H - 1, at(z + r) - z0);
    for (int v = (int)hi(0, at(z - r) - z0); v <= v1; v++) for (int u = (int)hi(0, at(x - r) - x0); u <= u1; u++) for (int q = cs[v * W + u]; q < cs[v * W + u + 1]; q++) if (!no || !no[cat[q]]) return true; return false;
  }
  int pick(Rnd& r) const { const double t = r() * total; int a = 0, b = n - 1; while (a < b) { const int m = (a + b) >> 1; if (cum[m] < t) a = m + 1; else b = m; } return a; }
  // one that starts between r0 and r1 m from a place (-1: none, in a few tries)
  int near(Rnd& r, double x, double z, double r0, double r1) const {
    for (int t = 0; t < 12; t++) {
      const double an = r() * PI * 2, d = r0 + r() * (r1 - r0); const int u = (int)fl((x + fcos(an) * d) / 400) - x0, v = (int)fl((z + fsin(an) * d) / 400) - z0; if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const int s = cs[v * W + u], m = cs[v * W + u + 1] - s; if (!m) continue; const int i = cat[s + (int)fl(r() * m)]; if (no && no[i]) continue; const double e = hyp2(sx[i] - x, sz[i] - z); if (e > r0 * 0.8 && e < r1 * 1.2) return i;
    } return -1;
  }
  // the place's baked lanes: bytes b (its own from now on, or freed) -> 1 taken; 0 not these lanes', or none; -1 baked against another network or layout
  int bake(u8* b, u32 size, const char* net, const char* lay) {
    AtHome s; const auto no_ = [&](int r) { hfree(b); return r; }; if (size < 8) return no_(0); u32 hl; memcpy(&hl, b, 4); if (hl > size - 4) return no_(0); const char* h = (const char*)b + 4;
    const auto is_ = [](const char* p, const char* k, int m) { for (int i = 0; i < m; i++) if (p[i] != k[i]) return false; return true; };
    const auto at = [&](const char* k, int m) -> const char* { for (u32 i = 0; i + m + 3 < hl; i++) if (h[i] == '"' && is_(h + i + 1, k, m) && h[i + 1 + m] == '"' && h[i + 2 + m] == ':') return h + i + 3 + m; return 0; };
    const auto num_ = [&](const char* k) { const char* p = at(k, 1); if (!p) return -1; i32 v = 0; while (*p >= '0' && *p <= '9') v = v * 10 + (*p++ - '0'); return v; };
    const auto same = [&](const char* k, const char* w) { const char* p = at(k, 3); if (!p || *p++ != '"') return false; while (*w) if (*p++ != *w++) return false; return *p == '"'; };
    if (!same("key", net) || !same("lay", lay)) return no_(-1); const i32 P = num_("P"), S = num_("S"), E = num_("E"); if (num_("v") != 1 || num_("n") != n || num_("N") != n || S != P - n) return no_(0);
    const auto pad = [](u32 v) { return (v + 3) & ~3u; }; u32 o = 4 + hl; if (P < 0 || S < 0 || E < 0 || (double)o + P * 2.0 + S + E * 4.0 + n * 2.0 > size) return no_(0); Baked k = {}; k.mem = b;
    k.dy = (const i16*)(b + o); o += pad(P * 2); k.sg = b + o; o += pad(S); k.et = (const u16*)(b + o); o += pad(E * 2); k.ey = (const i16*)(b + o); o += pad(E * 2); k.nd = (const i16*)(b + o); if (o + n * 2 > size) return no_(0);
    i32 *po = (i32*)halloc((n + 1) * 4), *eo = (i32*)halloc((n + 1) * 4), p = 0, e = 0; po[0] = eo[0] = 0; bool ok = true;
    for (int i = 0; i < n && ok; i++) { const i32 m = this->b[i] - a[i], s0 = p - i; if (s0 + m > S) { ok = false; break; } for (i32 q = s0; q < s0 + m; q++) if (k.sg[q] != NO_ADD) e += k.sg[q]; p += m + 1; po[i + 1] = p; eo[i + 1] = e; }
    if (!ok || p != P || e != E) { hfree(po); hfree(eo); return no_(0); } k.po = po; k.eo = eo; unbake(); bk = k; return 1;
  }
};
// n: lanes, top, slots, roads, kinds of road, the grid's x0, z0, W, H, signals. c: the columns, each its own from now on (roadLanes.js COLS)
EX(lnNew) Graph* lnNew(const i32* n, const uptr* c, double total) {
  AtHome s; Graph* G = (Graph*)halloc(sizeof(Graph)); memset(G, 0, sizeof *G); G->n = n[0]; G->top = n[1]; G->slots = n[2]; G->nRoads = n[3]; G->nr = n[4]; G->x0 = n[5]; G->z0 = n[6]; G->W = n[7]; G->H = n[8]; G->nKey = n[9]; G->total = total; int k = 0;
  const auto take = [&](auto*& p) { p = (__remove_reference_t(decltype(p)))c[k++]; }; take(G->road); take(G->a); take(G->b); take(G->piece); take(G->from); take(G->to); take(G->os); take(G->ol); take(G->cs); take(G->cat); take(G->of); take(G->fwd); take(G->deg); take(G->cum); take(G->len); take(G->sx); take(G->sz); take(G->is); take(G->light); take(G->key); take(G->off); return G;
}
EX(lnEnd) void lnEnd(Graph* G) { if (G) G->free(); }
EX(lnOnly) double lnOnly(Graph* G, const double* x1, const double* z1, const u8* gone) { return G->only(x1, z1, gone); }
EX(lnLeft) int lnLeft(const Graph* G, double x, double z, double r) { return G->left(x, z, r); }
EX(lnPick) int lnPick(const Graph* G, u32 seed, int skip) { Rnd r{seed}; while (skip-- > 0) r(); return G->pick(r); } // (tests)

#define WAY Street::
bool WAY graph() const { return G && G->n; }
// a new row for a lane of n points
int WAY row(int n) { grow(lanes.a, cl, nl + 1); Lane& L = *(lanes[nl] = keep<Lane>(1)); L.n = L.cp = n; double* q = keep<double>(n * 4); L.x = q; L.y = q + n; L.z = q + n * 2; L.L = q + n * 3; L.fix = keep<u8>(n); L.last = NONE_H; L.group = L.from = L.to = L.then = L.lastOut = -1; return nl++; }
// its length along the ground, and the circle round it
void WAY measured(Lane& L) { double s = 0; for (int i = 0; i < L.n; i++) { if (i) s += hyp2(L.x[i] - L.x[i - 1], L.z[i] - L.z[i - 1]); L.L[i] = s; } L.total = hi(s, 0.01); }
void WAY circled(Lane& L) { double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int i = 0; i < L.n; i++) { x0 = lo(x0, L.x[i]); x1 = hi(x1, L.x[i]); z0 = lo(z0, L.z[i]); z1 = hi(z1, L.z[i]); } L.cx = (x0 + x1) / 2; L.cz = (z0 + z1) / 2; L.r = hyp2(x1 - x0, z1 - z0) / 2 + 10; }
// onto the baked layout's surface where it is in: not a bridge's deck nor a tunnel's tube, nor a point the lanes' bake gave its height
void WAY onSurf(Lane& L) { if (laid) for (int i = 0; i < L.n; i++) { if (L.fix[i]) continue; const double y = m_street(Q_SURF, L.x[i], L.z[i], 0, 0); if (y == y) L.y[i] = y; } }
// a lane's points: beside its road's middle, to the driver's right; with the bake's heights and the points it added where the surface bends between them
void WAY points(int li, int i) {
  Graph& g = *G; const RoadIs& R = g.roadOf(i); const int m = g.b[i] - g.a[i] + 1; const bool f = g.fwd[i]; const Baked& B = g.bk; int e = B.mem ? B.eo[i] : 0; const int p0 = B.mem ? B.po[i] : 0, s0 = p0 - i, n = m + (B.mem ? B.eo[i + 1] - e : 0);
  if (g.nTmp < m * 4) { AtHome s; hfree(g.tmp); g.nTmp = m * 8; g.tmp = (double*)halloc(g.nTmp * 8); } m_street(Q_POINTS, g.road[i], g.a[i], m, (double)(uptr)g.tmp); const double* P = g.tmp; // (x, y, z, and 1 on a deck or in a tube: the road's own height, never the ground over it)
  Lane& L = *lanes[li]; if (n > L.cp) { double* q = keep<double>(n * 4); L.x = q; L.y = q + n; L.z = q + n * 2; L.L = q + n * 3; L.fix = keep<u8>(n); L.tip->vi = keep<i32>(n); L.cp = n; } L.n = n; const double off = R.oneway ? 0 : R.width * 0.25; Tip& T = *L.tip;
  const auto at = [&](int k) { return P + (f ? k : m - 1 - k) * 4; }; const auto road_ = [&](int k) { return f ? g.a[i] + k : g.b[i] - k; };
  const auto baked = [&](int k) { return B.mem && ((k > 0 && B.sg[s0 + k - 1] != NO_ADD) || (k + 1 < m && B.sg[s0 + k] != NO_ADD)); }; const auto Y = [&](int k) { return at(k)[1] + (baked(k) ? B.dy[p0 + k] / 100.0 : 0); };
  const auto side = [&](int k, double& x, double& z) { const double *p = at(k), *q0 = at(k ? k - 1 : 0), *q1 = at(k + 1 < m ? k + 1 : m - 1); double dx = q1[0] - q0[0], dz = q1[2] - q0[2], l = hyp2(dx, dz); if (l == 0) l = 1; dx /= l; dz /= l; x = p[0] - dz * off; z = p[2] + dx * off; };
  int o = 0; double x, z, nx = 0, nz = 0; side(0, x, z);
  for (int k = 0; k < m; k++) {
    if (k) { x = nx; z = nz; } if (k + 1 < m) side(k + 1, nx, nz); const double y = Y(k); L.x[o] = x; L.y[o] = y; L.z[o] = z; L.fix[o] = at(k)[3] != 0 || baked(k); T.vi[o++] = road_(k); const int c = B.mem && k + 1 < m ? B.sg[s0 + k] : NO_ADD; if (c == NO_ADD) continue;
    const double y1 = Y(k + 1); for (int j = 0; j < c; j++, e++) { const double t = B.et[e] / 65535.0; L.x[o] = x + (nx - x) * t; L.y[o] = y + (y1 - y) * t + B.ey[e] / 100.0; L.z[o] = z + (nz - z) * t; L.fix[o] = 1; T.vi[o++] = -1; }
  }
  T.deck0 = at(0)[3] != 0; T.deck1 = at(m - 1)[3] != 0; T.x = at(m - 1)[0]; T.y = at(m - 1)[1]; T.z = at(m - 1)[2]; onSurf(L); measured(L); circled(L);
}
// the street's number for a lane of the graph, made now if it isn't yet
int WAY laneOf(int i) {
  int li = G->num(i); if (li >= 0) return li; const Graph& g = *G; li = row(g.b[i] - g.a[i] + 1); Lane& L = *lanes[li]; L.tip = keep<Tip>(1); L.tip->vi = keep<i32>(L.n); L.tip->g = i; G->put(i, li); points(li, i);
  static const double SPEED[4] = {27, 20, 11, 14}; L.speed = SPEED[g.roadOf(i).kind]; L.from = g.from[i]; L.to = g.to[i]; L.jEnd = g.degOf(L.to) >= 3; L.jStart = g.degOf(L.from) >= 3; if (g.light && g.light[i] >= 0) for (int k = 0; k < g.nKey; k++) if (g.key[k] == L.to) { L.group = g.light[i]; L.off = g.off[k]; break; } return li;
}
int WAY pickLane() { return laneOf(G->pick(run)); }
int WAY nearLane(double r0, double r1) { const int i = G->near(run, camx, camz, r0, r1); return i < 0 ? -1 : laneOf(i); }
// the lane a car takes at the end of li: one leaving its end junction, not itself reversed unless there is no other (a dead end), sooner straight on than round a corner; -1: nowhere to go
int WAY nextLane(int li) {
  const Graph& g = *G; const int i = lanes[li]->tip->g, s = g.slot(g.to[i]), back = g.rev(i); int n = 0, one = -1; for (int k = g.os[s]; k < g.os[s + 1]; k++) if (g.ol[k] != back) { n++; one = g.ol[k]; }
  const auto on = [&](int k) { return k < 0 || (g.no && g.no[k]) ? -1 : laneOf(k); }; if (!n) return on(back); if (n == 1) return on(one);
  const Lane& L = *lanes[li]; const double ax = L.x[L.n - 1] - L.x[L.n - 2], az = L.z[L.n - 1] - L.z[L.n - 2]; double al = hyp2(ax, az); if (al == 0) al = 1;
  double few[16], *w = few; if (n > 16) { AtHome h; w = (double*)halloc(n * 8); } double sum = 0; int j = 0;
  for (int k = g.os[s]; k < g.os[s + 1]; k++) { const int m = g.ol[k]; if (m == back) continue; const Lane& M = *lanes[laneOf(m)]; const double bx = M.x[1] - M.x[0], bz = M.z[1] - M.z[0]; double bl = hyp2(bx, bz); if (bl == 0) bl = 1; const double c = (ax * bx + az * bz) / (al * bl);
    const int q = g.slot(g.to[m]), r = g.rev(m); bool leads = false; for (int t = g.os[q]; t < g.os[q + 1] && !leads; t++) leads = g.ol[t] != r; sum += w[j++] = hi(0.15, 0.5 + 1.5 * c) * (g.roadOf(m).kind == g.roadOf(i).kind ? 1.3 : 1) * (leads ? 1 : 0.15); } // (rarely into a road that only leads to a dead end)
  double t = run() * sum; j = 0; int to = one; for (int k = g.os[s]; k < g.os[s + 1]; k++) { if (g.ol[k] == back) continue; t -= w[j++]; if (t <= 0) { to = g.ol[k]; break; } } if (w != few) hfree(w); return on(to);
}
// a short curve from the end of lane a to the start of lane b through the junction, into row t (-1: a new one); -1: they meet. Through a junction the lanes' bake gave a height, with that in its middle
int WAY turn(int a, int b, int t) {
  const Lane &A = *lanes[a], &B = *lanes[b]; const Tip &p = *A.tip, &q = *B.tip; const int e = A.n - 1; const double x0 = A.x[e], y0 = A.y[e], z0 = A.z[e], x2 = B.x[0], y2 = B.y[0], z2 = B.z[0]; if (hyp2(x2 - x0, z2 - z0) < 0.6) return -1;
  const bool deck = p.deck1 && q.deck0; const int nd = G->bk.mem && !p.deck1 && !q.deck0 && A.fix[e] && B.fix[0] ? G->bk.nd[p.g] : NODE_NONE; const bool baked = nd != NODE_NONE; const double cy = baked ? p.y + nd / 100.0 : p.y; // (a junction out on a deck, a bridge's or a tunnel's: the turn on it too, not on the ground)
  const bool fresh = t < 0; if (fresh) t = row(7); Lane& T = *lanes[t]; for (int k = 0; k <= 6; k++) { const double s = k / 6.0, u = 1 - s; T.x[k] = u * u * x0 + 2 * u * s * p.x + s * s * x2; T.y[k] = u * u * y0 + 2 * u * s * cy + s * s * y2; T.z[k] = u * u * z0 + 2 * u * s * p.z + s * s * z2; T.fix[k] = baked || deck; }
  onSurf(T); measured(T); if (!fresh) return t; T.speed = lo(A.speed, B.speed) * 0.6; T.transient = 1; T.to = A.to; T.then = b; T.jEnd = A.jEnd; T.cx = p.x; T.cz = p.z; T.r = T.L[6] / 2 + 10; return t;
}
// the way from a onto b, made once and shared by the cars that take it: its turn, and its line, from a's stop line through the junction to a few metres into b, which says whose ways cross in there
Move* WAY wayTo(int a, int b) {
  const int t = turn(a, b, -1); const Lane &A = *lanes[a], &B = *lanes[b]; Move* m = keep<Move>(1); m->A = a; m->B = b; m->T = t; int n = 0;
  const auto at = [&](const Lane& L, double s) { int i = 0; while (i + 2 < L.n && L.L[i + 1] < s) i++; const int j = i + 1 < L.n ? i + 1 : L.n - 1; const double l = L.L[j] - L.L[i], k = l > 0 ? lo(1, hi(0, (s - L.L[i]) / l)) : 0; m->p[n++] = L.x[i] + (L.x[j] - L.x[i]) * k; m->p[n++] = L.z[i] + (L.z[j] - L.z[i]) * k; };
  at(A, A.total - lo(10, A.total * 0.5)); m->p[n++] = A.x[A.n - 1]; m->p[n++] = A.z[A.n - 1]; if (t >= 0) { m->p[n++] = lanes[t]->x[3]; m->p[n++] = lanes[t]->z[3]; } m->p[n++] = B.x[0]; m->p[n++] = B.z[0]; at(B, lo(6, B.total * 0.5));
  m->n = n; m->more = lanes[a]->moves; lanes[a]->moves = m; if (t >= 0) lanes[t]->mv = m; return m;
}
// the baked heights are in: every lane made already made again from them (their cars keep their places: the lengths are along the ground, the same), then their turns
void WAY rebaked() { for (int i = 0; i < nl; i++) if (lanes[i]->tip) points(i, lanes[i]->tip->g); for (int i = 0; i < nl; i++) if (lanes[i]->tip) for (Move* m = lanes[i]->moves; m; m = m->more) if (m->T >= 0) turn(m->A, m->B, m->T); }
// a piece of the baked layout came in (a box): the lanes, the turns and the parked cars in it, onto it
void WAY relevel(double x0, double z0, double x1, double z1) {
  for (int i = 0; i < nl; i++) { Lane& L = *lanes[i]; if (L.loop) continue; const double dx = hi(hi(x0 - L.cx, 0), L.cx - x1), dz = hi(hi(z0 - L.cz, 0), L.cz - z1); if (dx * dx + dz * dz > (L.r + 40) * (L.r + 40)) continue; for (int k = 0; k < L.n; k++) if (L.x[k] >= x0 && L.x[k] < x1 && L.z[k] >= z0 && L.z[k] < z1) { onSurf(L); break; } }
  for (int i = 0; i < nP; i++) { Parked& c = P[i]; if (c.x >= x0 && c.x < x1 && c.z >= z0 && c.z < z1) { c.y = gridAt(c.x, c.z) + 0.03; pDirty = 1; } }
}
// an old road that is left, where there are new ones too: what is baked for it is wanted once it is near, looked for every 400 m
void WAY older(double x, double z) { if (wants || !G) return; const double k = fl(x / 400) * 65536 + fl(z / 400); if (k == oldAt) return; oldAt = k; if (G->n && G->left(x, z, 2000)) wants = 1; }
#undef WAY
}

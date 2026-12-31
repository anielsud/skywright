// The cars on New York's new roads (ways.h): Street's cars (traffic.h: the same rows, drawn, shoved and knocked the same way) on lanes that come and go with the
// squares they lie in.
//  - a square's lanes and turns are Lanes numbered from its Road's first on; they are its points where they lie (Lane::pt), nothing copied. When it goes (ways),
//    the cars on it go back to the idle ones and nobody keeps a number of its
//  - a car knows its next three lines (Car::next, nx1, nx2), chosen as it comes near them: it brakes for what is on them, and knows which turn it takes when it asks
//    whether it may
//  - at a junction: the light, or a full stop first where there is a sign; then whoever's turn crosses its own (Line's meets) is waited for: those on it, and, where the
//    data says this one gives way, those about to be. People on a crossing are waited for before it, the car's own arm's and the one it leaves by
//  - two lanes that run together: the one that gives way stops short of the stretch they share while one of the other's is in it or about to be; without one that does, one
//    from each. A lane one car wide for both ways is entered while nobody is on it the other way, as far as it goes on so. A lane to a dead end is not chosen. Where the map
//    ends (or the squares with ways do), cars drive on, shrinking to nothing, and come in the same way
//  - they decide every step near the camera, every second or third one past CALM of it (rolls); in the steps between they roll on at the speed they have, as the near ones
//    do in the frames between steps: seen from there they go as smoothly, and what is between them is measured in more than those tenths of a second
//  - how many there are is so many a metre of lane within REACH of the camera (stream). They come and go at that distance, where they shrink to nothing over its last
//    tenth, and never in sight; a lane that leads nowhere is only taken when there is no other, and whoever is stuck at its end goes when nobody looks
#pragma once
#include "traffic.h"
namespace game {
using ways::P3;
struct Road { ways::Head* H; u32 uid; i32 a, c, first, n, room; i16 nb[9]; u8 raw, edge; Lane* L; void* mem; double busy; }; // (busy: how many of a city's cars there are here: Street's land in the country round it; raw: some of its lanes have never had cars put on them; edge: cars come in from beyond the map on some)
static const int MOST_ROADS = 512, RUN = 64; static const double CALM = 350, RIM = 0.1, STEP_M = 20, TOWED = 0.02; // (RUN: lanes' numbers are given out so many at a time)

#define WAY Street::
inline const ways::Head& WAY headOf(const Lane& L) const { return *road[L.road].H; }
inline double WAY dice() { die ^= die << 13; die ^= die >> 17; die ^= die << 5; return die / 4294967296.0; }
inline bool WAY stuck(int li, Car& c) { V3 p, d; point(li, c.s, p, d, &c); return unseen(p, 12); } // (at the end of where it can go, and nobody sees)
inline bool WAY unseen(V3 p, double r) const { return eyed && !sees(eye, p, r); }
inline int WAY lineId(const Road& r, int sq, int i) const { const int q = r.nb[sq]; return q < 0 || i < 0 ? -3 : road[q].first + i; }

// ---- squares in and out. all: every one out
void WAY ways(bool all) {
  if (!nPool || (!all && roadsAt == MAP.wayed)) return; roadsAt = MAP.wayed; bool ch = false;
  for (int k = 0; k < nRoad; k++) { Road& r = road[k]; if (!r.H) continue; ways::Head* h = all ? 0 : ways::at(r.a, r.c); if (h != r.H || h->uid != r.uid) { leave(k); ch = true; } }
  if (!all) for (int q = 0; q < MAP.na * MAP.nc; q++) { ways::Head* h = (ways::Head*)MAP.s[q].w; if (!h) continue; int at = -1, free = -1; for (int k = 0; k < nRoad && at < 0; k++) { if (road[k].H == h) at = k; else if (!road[k].H && free < 0) free = k; } if (at >= 0) continue; if (free < 0) { if (nRoad == MOST_ROADS) continue; free = nRoad++; } enter(free, h); ch = true; }
  if (!ch) return; for (int k = 0; k < nRoad; k++) if (road[k].H) for (int i = 0; i < road[k].n; i++) road[k].L[i].before = -1; for (int k = 0; k < nRoad; k++) { Road& r = road[k]; if (!r.H) continue; for (int s = 0; s < 9; s++) { r.nb[s] = -1; for (int j = 0; j < nRoad; j++) if (road[j].H && road[j].a == r.a + s % 3 - 1 && road[j].c == r.c + s / 3 - 1) r.nb[s] = (i16)j; } for (int i = 0; i < r.n; i++) { r.L[i].leads = 0; if (i >= r.H->nl) continue; const ways::Line& e = r.H->ln(i); for (int q = 0; q < e.nnext; q++) { const ways::Next& x = r.H->of<ways::Next>(r.H->next)[e.next + q]; const int id = lineId(r, x.sq, x.line); if (id >= 0) lanes[id]->before = r.first + i; } } } metres = -1;
}
void WAY enter(int k, ways::Head* h) {
  Road& r = road[k]; r = {}; r.H = h; r.uid = h->uid; r.a = h->a; r.c = h->c; r.n = h->nl + h->nt; r.room = (r.n + RUN - 1) / RUN * RUN; r.raw = 1; { const squares::Slot* q = squares::slot(r.a, r.c); r.busy = !even && q && q->is & 16 ? land : 1; }
  int at = 0; for (int run = 0; run < r.room && at < nw; at += RUN) { run = lanes.b[at] ? 0 : run + RUN; if (run == r.room) { at -= r.room - RUN; break; } } // (a stretch of numbers nobody has)
  if (at + r.room > nw) { at = nw; grow(lanes.b, cw, nw + r.room); nw += r.room; memset(lanes.b + at, 0, r.room * sizeof(Lane*)); } at += WAY0; r.first = at;
  i32 seats = 0; for (int i = 0; i < r.n; i++) seats += (i32)(h->ln(i).len / 5) + 3; const u32 z = r.n * sizeof(Lane); r.mem = halloc(z + seats * 4 + 16); memset(r.mem, 0, z); r.L = (Lane*)r.mem; i32* q = (i32*)((char*)r.mem + z);
  for (int i = 0; i < r.n; i++) {
    Lane& L = r.L[i]; const ways::Line& e = h->ln(i); const P3 *p = h->of<P3>(h->pt) + e.at; i32 x0 = 1 << 20, x1 = -x0, z0 = x0, z1 = -x0; for (int j = 0; j < e.n; j++) { x0 = p[j].x < x0 ? p[j].x : x0; x1 = p[j].x > x1 ? p[j].x : x1; z0 = p[j].z < z0 ? p[j].z : z0; z1 = p[j].z > z1 ? p[j].z : z1; }
    L.pt = p; L.n = e.n; L.total = e.len; L.speed = e.speed; L.cx = h->x + (x0 + x1) / 200.0; L.cz = h->z + (z0 + z1) / 200.0; L.r = hyp2(x1 - x0, z1 - z0) / 200 + 10; L.y0 = h->py(p[0]); for (int j = 1; j < e.n; j++) L.rise = (float)hi(L.rise, ab(h->py(p[j]) - L.y0)); L.last = NONE_H; L.then = -1; L.transient = i >= h->nl; L.road = k; L.raw = i < h->nl; L.mine = -9; L.fork = -1; L.q = q; L.cq = (i32)(e.len / 5) + 3; q += L.cq; lanes[at + i] = &L;
  }
  auto wayless = [&](int sq) { const squares::Slot* s = squares::slot(h->a + sq % 3 - 1, h->c + sq / 3 - 1); return !s || !(s->is & 2); };
  for (int i = 0; i < h->nl; i++) { const ways::Line& e = h->ln(i); const int out = e.flags >> 8 & 7, in = e.flags >> 5 & 7; bool off = out == ways::MAP_END || out == ways::SIGNS_END; if (e.nnext) { off = true; for (int k = 0; k < e.nnext; k++) if (!wayless(h->of<ways::Next>(h->next)[e.next + k].sq)) off = false; } else if (e.to >= 0) off = wayless(e.toSq); r.L[i].edge = (off ? 1 : 0) | (in == ways::MAP_END ? 2 : 0); r.edge |= r.L[i].edge & 2; }
  forks(r); for (int i = h->nl; i < r.n; i++) if (h->ln(i).joint < 0) r.L[h->ln(i).from].then = at + i; // (a street's end's way round)
}
// lines that start at one point, or run into one lane: how long they are in each other's way (within CLEAR of each other)
static double together(const Lane& A, const Lane& B, bool back) {
  static const double CLEAR = 200; const Lane* L[2] = {&A, &B}; i32 k[2] = {back ? A.n - 1 : 0, back ? B.n - 1 : 0}; const double most = lo(130, lo(A.total, B.total)); const int st = back ? -1 : 1;
  for (double s = 1; s < most; s++) { double x[2], z[2]; for (int q = 0; q < 2; q++) { const Lane& l = *L[q]; const double at = back ? l.total - s : s; i32& i = k[q]; while (i + st > 0 && i + st < l.n - 1 && (back ? l.pt[i + st].s > at : l.pt[i + st].s < at)) i += st; const P3 &a = l.pt[i], &b = l.pt[i + st]; const double d = b.s - a.s, t = d != 0 ? clampd((at - a.s) / d, 0, 1) : 0; x[q] = a.x + (b.x - a.x) * t; z[q] = a.z + (b.z - a.z) * t; } if (hyp2(x[0] - x[1], z[0] - z[1]) > CLEAR) return s; }
  return most;
}
void WAY forks(Road& r) {
  const ways::Head& h = *r.H; areset(); struct K { u32 at; i32 y, i; }; K* S = anew<K>(r.n + 1); for (int i = 0; i < r.n; i++) { const P3& p = r.L[i].pt[0]; S[i] = {(u32)(u16)p.x << 16 | (u16)p.z, p.y, i}; } msort(S, r.n, [](const K& a, const K& b) { return a.at != b.at ? a.at < b.at : a.y != b.y ? a.y < b.y : a.i < b.i; });
  for (int a = 0, b; a < r.n; a = b) { for (b = a + 1; b < r.n && S[b].at == S[a].at && S[b].y == S[a].y; b++) {} if (b - a < 2) continue; for (int k = a; k < b; k++) { Lane& L = r.L[S[k].i]; L.fork = S[k + 1 < b ? k + 1 : a].i; for (int q = a; q < b; q++) if (q != k) L.apart = (float)hi(L.apart, together(L, r.L[S[q].i], false)); if (S[k].i < h.nl) L.apart = (float)hi(L.apart, h.ln(S[k].i).split * .1); } }
  for (int i = 0; i < h.nl; i++) for (int s = h.ln(i).sib; s >= 0 && s != i; s = h.ln(s).sib) r.L[i].joined = (float)hi(hi(r.L[i].joined, h.ln(i).merge * .1), together(r.L[i], r.L[s], true));
}
// the nearest car ahead of front on a line that started where this one did, and isn't clear of it yet: how far, u: how fast (INF: none)
double WAY beside(const Lane& L, int li, double front, int ci, double& u) {
  if (L.fork < 0 || front > L.apart) return INF; const Road& r = road[L.road]; double best = INF; for (int s = L.fork; s != li - r.first; s = r.L[s].fork) { const Lane& O_ = r.L[s]; for (int k = 0; k < O_.nq; k++) { const Car& o = C[O_.q[k]]; const double b = o.s - half(o); if (b > L.apart) break; if (O_.q[k] == ci || o.s + half(o) < front || (o.s < front - 1 && b < front)) continue; if (b - front < best) { best = b - front; u = o.v; } } } return best;
}
// how fast one may go to be able to stop gap metres on, or behind something going at u: braking at BR, a moment's thought before it
static inline double safe(double gap, double u) { const double BR = 3, THINK = .7, b = BR * THINK; return gap <= 0 ? hi(0, u - 1) * .5 : -b + sq(b * b + u * u + 2 * BR * gap); }
// how fast car c, its front D short of lane li's end, may go for those on the lane li runs together with (INF: as it likes). on: it is on li, not only coming to it
double WAY merging(int ci, int li, double D, double dt, bool on) {
  const Lane& L = *lanes[li]; const Road& r = road[L.road]; const ways::Head& h = *r.H; const ways::Line& e = h.ln(li - r.first); if (e.sib < 0) return INF;
  double J = L.joined; if (J > L.total - 1 && L.before >= 0) { const Road& q = road[lanes[L.before]->road]; J += q.H->ln(L.before - q.first).merge * .1; } if (D > J + 60) return INF; // (a stretch can begin in the piece before)
  Car& c = C[ci]; const bool gives = e.flags & ways::F_GIVES; const double to = D - J, hc = half(c); double w = INF; bool wait = false; // (to: how far the stretch they share is)
  for (int s = e.sib; s != li - r.first; s = h.ln(s).sib) {
    const Lane* S = &r.L[s]; const int si = r.first + s; const bool theirs = h.ln(s).flags & ways::F_GIVES; double off = 0; for (int back = 0; back < 2; back++) {
      for (int k = 0; k < S->nq; k++) { const int oi = S->q[k]; const Car& o = C[oi]; if (oi == ci || (back && o.next != si && (o.next != -2 || road[S->road].H->ln(S - road[S->road].L).nnext != 1))) continue; const double ho = half(o), od = off + S->total - o.s - ho, g = D - od; // (g: how far its front is ahead)
        if (theirs && !gives && od > J && (o.jw < 8 || od > J + 6)) continue; /* (it waits for this one; but not for ever: then one from each) */ if (g > 0 || (g == 0 && oi < ci)) w = lo(w, hi(to > 15 ? 4 : 0, safe(g - 2 * ho - 2, o.v))); else if (gives && !theirs && to > -.5 && c.jw < 8 && -g < 2 * hc + 6 + o.v * 1.5 + hi(0, o.v - c.v) * 2) wait = true; }
      if (S->before < 0 || S->total > 60) break; off = S->total; S = lanes[S->before]; } }
  if (wait && to > c.v * c.v / 12 - .5) { w = lo(w, safe(to, 0)); if (on && c.v < 1) c.jw += dt; } return w;
}
// is somebody on lane li, one car wide for both ways, coming the other way, or about to, as far as it goes on so? take: if not, it is car c's now; and once c has waited
// long enough, nobody else enters after those who are on it
bool WAY narrow(int ci, int li, bool take) {
  bool on = false, asked = false; for (int go = 0; go < 2; go++) { int id = li; for (int k = 0; k < 6 && id >= 0; k++) { Lane& L = *lanes[id]; const Road& r = road[L.road]; const ways::Line& e = r.H->ln(id - r.first); if (L.transient || !(e.flags & ways::F_NARROW)) break;
      auto others = [&](const Lane& O_) { return O_.nq > 1 || (O_.nq && O_.q[0] != ci); }; if (go) { L.mine = T; L.whose = ci; } else { if (e.twin >= 0) { const Lane& O_ = r.L[e.twin]; on |= others(O_); asked |= T - O_.mine < .6 && O_.whose != ci; } if (L.then >= 0) on |= others(L) || others(*lanes[L.then]); } /* (one that comes back the same way: one car at a time) */
      if (!e.nnext) break; const ways::Next& n = r.H->of<ways::Next>(r.H->next)[e.next]; id = lineId(r, n.sq, n.line); } if (!take || asked || (on && C[ci].jw < 8)) break; }
  return on || asked;
}
void WAY leave(int k) {
  Road& r = road[k]; for (int i = 0; i < r.n; i++) { Lane& L = r.L[i]; while (L.nq) retire(L.q[L.nq - 1]); if (L.on) unuse(r.first + i); } auto in = [&](double v) { return v >= r.first && v < r.first + r.room; };
  for (int c = pool0; c < pool0 + nPool; c++) { Car& q = C[c]; if (in(q.next)) q.next = -2; if (q.next == -2 || in(q.nx1)) q.nx1 = -2; if (q.nx1 == -2 || in(q.nx2)) q.nx2 = -2; if (in(q.fr1)) q.fr1 = -1; if (in(q.from)) q.from = -1; if (in(q.home)) q.home = -1; q.segP = -1; }
  for (int q = 0; q < nRoad; q++) if (q != k && road[q].H) for (int i = 0; i < road[q].n; i++) if (in(road[q].L[i].before)) road[q].L[i].before = -1;
  int n = 0; for (int i = 0; i < nNear; i++) if (!in(nearL[i])) nearL[n++] = nearL[i]; nNear = n; n = 0; for (int i = 0; i < nFar; i++) if (far[i] >= 0 || !in(~far[i])) far[n++] = far[i]; nFar = n; for (int i = 0; i < r.room; i++) lanes[r.first + i] = 0; hfree(r.mem); r = {};
}
// a car off the roads, to be used again
void WAY retire(int ci) { Car& c = C[ci]; if (c.path >= 0) quit((int)c.path, ci); c.path = -1; c.next = c.nx1 = c.nx2 = -2; c.from = c.home = -1; c.loose = c.thin = c.jw = c.halt = c.brake = 0; idle[nIdle++] = ci; }

// ---- where a line leads. follow: the line after it, chosen (-1: nowhere; -3: into a square that isn't in)
// is there a way on from here that isn't the end of everything? (1 yes, 2 no)
int WAY leadsOn(int li, int deep) {
  if (li < 0 || !lanes[li]) return li == -1 ? 2 : 1; Lane& L = *lanes[li]; if (L.leads) return L.leads; if (deep <= 0) return 1; const Road& r = road[L.road]; const ways::Head& h = *r.H; const ways::Line& e = h.ln(li - r.first); int v = 2; if (!L.transient && (e.flags & ways::F_DEAD)) return L.leads = 2; if ((L.edge & 1) && (e.flags >> 8 & 7) != ways::SIGNS_END) return L.leads = 1;
  if (L.transient) v = leadsOn(lineId(r, e.toSq, e.to), deep); else if (e.nnext) { for (int k = 0; k < e.nnext && v == 2; k++) { const ways::Next& n = h.of<ways::Next>(h.next)[e.next + k]; v = leadsOn(lineId(r, n.sq, n.line), deep - 1); } }
  else if (e.to >= 0) { const int q = r.nb[e.toSq]; if (q < 0) v = 1; else { const Road& o = road[q]; const ways::Joint& j = o.H->jt(e.to); for (int k = 0; k < j.nturn && v == 2; k++) { const ways::Line& t = o.H->ln(o.H->nl + j.turn + k); if (lineId(o, t.fromSq, t.from) == li) v = leadsOn(lineId(o, t.toSq, t.to), deep - 1); } } }
  else if (L.then >= 0) v = 1; if (deep >= 5 || v == 2) L.leads = (u8)v; return v;
}
int WAY follow(int li) {
  Lane& L = *lanes[li]; const Road& r = road[L.road]; const ways::Head& h = *r.H; const ways::Line& e = h.ln(li - r.first); if (L.transient) return lineId(r, e.toSq, e.to);
  double w[32], sum = 0; i32 to[32]; int n = 0; auto may = [&](int id, int onto, double much) { if (n == 32) return; if (leadsOn(onto, 5) == 2) much *= 1e-4; else if (onto >= 0 && lanes[onto]->then >= 0) much *= .3; to[n] = id; w[n++] = much; sum += much; };
  if (e.nnext) { for (int k = 0; k < e.nnext; k++) { const ways::Next& x = h.of<ways::Next>(h.next)[e.next + k]; const int id = lineId(r, x.sq, x.line); if (id < 0) return id; may(id, id, 1); } }
  else if (e.to >= 0) { const int q = r.nb[e.toSq]; if (q < 0) return -3; const Road& o = road[q]; const ways::Joint& j = o.H->jt(e.to); static const double LIKE[4] = {.62, .19, .17, .02}; for (int k = 0; k < j.nturn; k++) { const int i = o.H->nl + j.turn + k; const ways::Line& t = o.H->ln(i); if (lineId(o, t.fromSq, t.from) == li) may(o.first + i, lineId(o, t.toSq, t.to), LIKE[t.kind & 3]); } }
  else return L.then; if (!n) return -1; double x = dice() * sum; for (int k = 0; k < n; k++) if ((x -= w[k]) < 0) return to[k]; return to[n - 1];
}
// the k-th line after the one car c is on
int WAY way(Car& c, int k) { double* n = &c.next; for (int i = 0; i <= k; i++) { if (n[i] != -2) { if (n[i] < 0) return (int)n[i]; continue; } const int li = i ? (int)n[i - 1] : (int)c.path, f = follow(li); if (f == -3) return -3; n[i] = f; if (f < 0) return f; } return (int)n[k]; }

// ---- a line's step
double WAY limit(const Lane& L, double s, Car* memo, int li) const { const int k = seg(L, s, memo, li); const P3 &a = L.pt[k], &b = L.pt[k + 1]; const double l = b.s - a.s, t = l > 0 ? clampd((s - a.s) / l, 0, 1) : 0; return (a.v + (b.v - a.v) * t) / 100; }
int WAY seg(const Lane& L, double s, Car* memo, int li) const {
  int a = 0, b = L.n - 2; const int h = memo && memo->segP == li ? (int)memo->seg : -1; if (h >= 0 && h <= b && L.pt[h].s <= s && (h == b || L.pt[h + 1].s > s)) return h; if (h >= 0 && h < b && L.pt[h + 1].s <= s && (h + 1 == b || L.pt[h + 2].s > s)) a = b = h + 1;
  while (a < b) { const int m = (a + b + 1) >> 1; if (L.pt[m].s <= s) a = m; else b = m - 1; } if (memo) { memo->seg = a; memo->segP = li; } return a;
}
// has car c, front d metres short of the line, to wait for others before it takes turn t?
bool WAY yields(int ci, int t, double d, const ways::Joint& j) {
  Car& c = C[ci]; Lane& A = *lanes[t]; const Road& r = road[A.road]; const ways::Head& h = *r.H; const ways::Line& q = h.ln(t - r.first); const double wait = c.jw, len = mod(c).L; const int li = lineId(r, q.fromSq, q.from);
  if (wait < 40) { const int bi = lineId(r, q.toSq, q.to); if (bi >= 0) { if (narrow(ci, bi, wait > 8)) return true;  const Lane& B = *lanes[bi]; if (B.nq) { const Car& o = C[B.q[0]]; double room = o.s - half(o); for (int k = 0; k < A.nq; k++) if (A.q[k] != ci) room -= mod(C[A.q[k]]).L + 2; if (o.v < 3 && room < len + 2.5) return true; } } } // (no room to be clear of it: not into the junction)
  const u16* M = h.of<u16>(h.meet) + q.next; for (int k = 0; k < q.nnext; k++) {
    const int mi = r.first + h.nl + (M[k] & 0x7fff); const Lane& O_ = *lanes[mi]; const ways::Line& e = h.ln(mi - r.first); if (wait < 25 && (O_.nq || (T - O_.mine < .6 && O_.whose != ci))) return true;
    const int fi = lineId(r, e.fromSq, e.from); if (fi < 0 || wait > 12) continue; const Lane& F = *lanes[fi]; if (!F.nq) continue; const int oi = F.q[F.nq - 1]; Car& o = C[oi]; if (oi == ci || o.path != fi || o.next != mi) continue; if (ringed(li, fi) && foremost(ci, li, d)) continue; /* (it stands behind this one, in the lane that ends beside this one's) */ const ways::Line& f = road[F.road].H->ln(fi - road[F.road].first);
    if (M[k] >> 15) { if (j.kind == ways::J_SIGNALS && ways::light(j, f.group, clock) == 0) continue; if (f.ctl == ways::C_STOP && o.halt < .8) continue; const double od = F.total - o.s - half(o); if (od / hi(o.v, 3) < 3.5 + d / hi(c.v, 3)) return true; }
    else if (c.halt > 0 && o.halt > c.halt + .05 && F.total - o.s - half(o) < 3) return true; // (all stop: who stopped first goes first)
  }
  return false;
}
// do two lanes end side by side at one junction, or run into the same lane?
bool WAY ringed(int a, int b) { if (a < 0 || a == b || lanes[a]->road != lanes[b]->road) return false; const Road& r = road[lanes[a]->road]; const int me = a - r.first; for (int s = r.H->ln(me).sib; s >= 0 && s != me; s = r.H->ln(s).sib) if (r.first + s == b) return true; return false; }
// is nobody between car c, its front D metres short of lane li's end, and the junction? (Whoever has somebody before it must not keep a turn for itself: those who wait for that turn would wait for nobody)
bool WAY foremost(int ci, int li, double D) {
  const Lane& L = *lanes[li]; if (L.q[L.nq - 1] != ci) return false; const Road& r = road[L.road]; const ways::Head& h = *r.H; const int me = li - r.first; if (h.ln(me).sib < 0) return true;
  for (int s = h.ln(me).sib; s != me; s = h.ln(s).sib) { const Lane& O_ = r.L[s]; if (!O_.nq) continue; const int oi = O_.q[O_.nq - 1]; const double od = O_.total - C[oi].s - half(C[oi]); if (od < L.joined && (od < D || (od == D && oi < ci))) return false; } return true;
}
// how fast car c may come on to the junction lane li ends at, its front D metres short of it, to take turn t. on: it is on that lane, not only coming to it
double WAY gate(int ci, int li, int t, double D, double dt, bool on) {
  Car& c = C[ci]; const Lane& L = *lanes[li]; const Road& r = road[L.road]; const ways::Line& e = r.H->ln(li - r.first); if (e.to < 0 || r.nb[e.toSq] < 0) return INF; const Road& o = road[r.nb[e.toSq]]; const ways::Joint& j = o.H->jt(e.to);
  const double v = c.v; const int sig = e.ctl == ways::C_SIGNAL ? ways::light(j, e.group, clock) : 2, over = e.toLeg < j.nleg ? o.H->am(j.leg + e.toLeg).cross : -1; // (over: the crossing before it)
  const bool hard = D < v * v / 12 - .3; bool stop = false, others = false; double w = INF; // (hard: too near to stop)
  if (sig == 0 && !hard) stop = true; else if (sig == 1 && !(c.jw > 2 && D < 3) && D > v * v / 7) stop = true;
  if (e.ctl == ways::C_STOP && c.halt < .8) { stop = true; if (on && D < 2.5 && v < .4) c.halt += dt; }
  if (over >= 0 && !hard && ways::crossed(*o.H, over, clock, j.kind == ways::J_SIGNALS ? 0 : D / hi(v, 3) + 1)) stop = true;
  if (e.ctl == ways::C_GIVE && D < 20) w = hi(4, safe(D, 4));
  if (!stop && t >= 0 && D < v * v / 5 + 8) { if (!hard && yields(ci, t, D, j)) stop = others = true; else if (on && foremost(ci, li, D)) { lanes[t]->mine = T; lanes[t]->whose = ci; const Road& q = road[lanes[t]->road]; const ways::Line& x = q.H->ln(t - q.first); if (const int bi = lineId(q, x.toSq, x.to); bi >= 0) narrow(ci, bi, true); } }
  if (stop) w = lo(w, safe(D - .2, 0)); if (on) { if (others && v < 1) c.jw += dt; if (c.halt > 0) c.halt += dt; } return w;
}
// is this one of the steps in which the cars on a lane far off only roll on? Then they have. (Not where cars leave the map or come onto it: they shrink by the metre there)
bool WAY rolls(int li, Lane& L) {
  if (!cam || L.edge || !(L.last == L.last)) return false; const double d = hyp2(L.cx - camx, L.cz - camz) - L.r; const int each = d < CALM ? 1 : d < CALM * 2 ? 2 : 3; if ((ticks + li) % each == 0 || T - L.last > .4) return false;
  const double adv = hi(0, T - L.last - L.kin); L.kin += adv; for (int k = 0; k < L.nq; k++) { Car& c = C[L.q[k]]; c.s += c.v * adv; c.roll += c.v * adv; if (c.s >= L.total) moves[nMv++] = L.q[k]; } return true;
}
void WAY stepWay(int li, double DT) {
  Lane& L = *lanes[li]; const Road& r = road[L.road]; const ways::Head& h = *r.H; const ways::Line& e = h.ln(li - r.first); const double last = L.last == L.last ? L.last : T - DT, dt = lo(T - last, 0.5), adv = lo(0.5, hi(0, T - last - L.kin)), tot = L.total; L.last = T; L.kin = 0; if (L.nq > 1) sorted(L);
  const double dc = cam ? hyp2(L.cx - camx, L.cz - camz) : 0; const bool rim = cam && dc + L.r > reach * (1 - RIM);
  const ways::Joint* tj = L.transient && e.joint >= 0 ? &h.jt(e.joint) : 0; const int exit = tj && e.hold && e.toLeg < tj->nleg ? h.am(tj->leg + e.toLeg).cross : -1; // (and the one a turn leaves by)
  decided += L.nq; for (int i = L.nq - 1; i >= 0; i--) {
    const int ci = L.q[i], ai = i + 1 < L.nq ? L.q[i + 1] : -1; Car& c = C[ci]; const double hc = half(c), v = c.v, front = c.s + hc, D = tot - front, look = v * v / 4 + 30;
    if (rim) { V3 p, d; point(li, c.s, p, d, &c); const double far_ = hyp2(p.x - camx, p.z - camz); c.thin = clampd((far_ / reach - (1 - RIM)) / RIM, 0, 1); if (c.thin >= 1) { gone[nGone++] = ci; continue; } } else c.thin = 0;
    if (L.edge) { static const double FADE = 25; if (L.edge & 1) c.thin = hi(c.thin, clampd(1 - D / FADE, 0, 1)); if (L.edge & 2) c.thin = hi(c.thin, clampd(1 - (c.s - hc) / FADE, 0, .98)); if ((L.edge & 1) && D < .5) { gone[nGone++] = ci; continue; } } // (off the map)
    double w = lo(limit(L, c.s, &c, li), limit(L, lo(tot, c.s + v * .5), 0, li)) * c.want; auto less = [&](double x) { if (x < w) w = x; };
    if (ai >= 0) less(safe(C[ai].s - half(C[ai]) - front - 2, C[ai].v));
    { double u = 0; const double g = beside(L, li, front, ci, u); if (g < INF) less(safe(g - 1.5, u)); }
    if (!L.transient && e.sib >= 0) less(merging(ci, li, D, dt, true));
    if (!L.transient && e.sib < 0 && e.merge && e.nnext == 1 && D >= look) { const ways::Next& x = h.of<ways::Next>(h.next)[e.next]; const int id = lineId(r, x.sq, x.line); if (id >= 0) less(merging(ci, id, D + lanes[id]->total, dt, false)); } // (the stretch goes on in the next piece)
    if (D < look) {
      // what it comes to: slower lines, the car ahead beyond this one's end
      double at = D; for (int k = 0; k < 3 && at < look; k++) { const int n = way(c, k); if (n < 0) { if (k || (L.edge & 1)) break; less(safe(at - .5, 0)); if (D < 4 && v < .5 && (n == -3 || stuck(li, c)) && cam) gone[nGone++] = ci; break; }
        const Lane& N = *lanes[n]; const double u = N.pt[0].v / 100.0 * c.want, to = hi(0, at + hc); less(sq(u * u + 3.6 * to)); { double w2 = 0; const double g = beside(N, n, -at, ci, w2); if (g < INF) less(safe(g - 1.5, w2)); } if (ai < 0 && N.nq) { const Car& o = C[N.q[0]]; if (N.q[0] != ci) less(safe(at + o.s - half(o) - 2, o.v)); break; } if (k < 2 && !N.transient) less(merging(ci, n, at + N.total, dt, false)); if (!k && !L.transient && !N.transient && !(e.flags & ways::F_NARROW) && c.jw < 40 && D < v * v / 5 + 8) { if (narrow(ci, n, true)) { less(safe(D - .3, 0)); if (v < 1) c.jw += dt; } } if (k < 2 && !N.transient) less(gate(ci, n, way(c, k + 1), at + N.total, dt, false)); at += N.total; }
      if (D > -.3 && !L.transient && e.to >= 0) less(gate(ci, li, way(c, 0), D, dt, true));
    }
    if (exit >= 0) { const double E = tot - e.hold / 100.0 - front; if (E > -.5 && E < look && ways::crossed(h, exit, clock, E / hi(v, 2) + 1.5)) less(safe(E, 0)); }
    drive(c, lo(w, held(c)), dt, adv); if (c.s >= tot) moves[nMv++] = ci;
  }
}
// past its line's end, onto the next
void WAY onto(int ci) {
  Car& c = C[ci]; const int li = (int)c.path; Lane& L = *lanes[li]; const int n = way(c, 0); if (n < 0 || lanes[n]->nq >= lanes[n]->cq) { c.s = L.total - .01; c.v = 0; return; }
  if (Lane& N = *lanes[n]; N.nq && C[N.q[0]].s - half(C[N.q[0]]) < half(c) && C[N.q[0]].from != li) { c.s = L.total - .01; c.v = lo(c.v * .5, C[N.q[0]].v); return; } /* (one that came the other way is still there) */
  const double over = c.s - L.total; quit(li, ci); Lane& N = *lanes[n]; if (!N.nq || !(N.last == N.last)) { N.last = T; N.kin = 0; } if (L.near) nearBy(n); c.s = lo(over, N.total * .99) - c.v * hi(0, T - N.last - N.kin); /* (what the others there have still to be moved on) */ c.fr1 = c.from; c.from = li; c.next = c.nx1; c.nx1 = c.nx2; c.nx2 = -2; if (!L.transient) c.jw = c.halt = 0; onLine(n, ci);
}
void WAY onLine(int li, int ci) { Lane& L = *lanes[li]; int k = L.nq++; for (; k > 0 && C[L.q[k - 1]].s > C[ci].s; k--) L.q[k] = L.q[k - 1]; L.q[k] = ci; C[ci].path = li; use(li); }
// where a car on a line is: its middle between its axles, the way it points along them
void WAY poseOn(int li, Car& c, V3& p, V3& d) {
  const double a = mod(c).L * .3; V3 f, b, u; auto at = [&](double s, V3& o) { /* (over as many lines' ends as it reaches: a line can be shorter than a bus) */
    int k = li; auto is = [&](double v) { return v >= 0 && lanes[(int)v]; }; const double past[3] = {c.next, c.nx1, c.nx2}, back[2] = {c.from, c.fr1};
    for (int i = 0; i < 3 && s > lanes[k]->total && is(past[i]); i++) { s -= lanes[k]->total; k = (int)past[i]; } for (int i = 0; i < 2 && s < 0 && is(back[i]); i++) { k = (int)back[i]; s += lanes[k]->total; } point(k, clampd(s, 0, lanes[k]->total), o, u, 0); };
  at(c.s + a, f); at(c.s - a, b); p = (f + b) * .5; d = f - b; const double l = len(d); if (l > .2) d = d * (1 / l); else { point(li, c.s, p, d, &c); }
}

// ---- how many there are, and where they come in
// a car put on lane li at s, if there is room for it and one that may drive there; grow: it is let grow (somebody may be looking)
bool WAY spawn(int li, double s) {
  Lane& L = *lanes[li]; if (!nIdle || L.nq >= L.cq || leadsOn(li, 5) == 2 || narrow(-1, li, false)) return false; const int cls = road[L.road].H->ln(li - road[L.road].first).cls % 10; int k = -1; for (int t = 0; t < 6; t++) { k = (int)(dice() * nIdle); if (mod(C[idle[k]]).only >= (cls == 9 ? 0 : cls)) break; k = -1; } if (k < 0) return false;
  const int ci = idle[k]; Car& c = C[ci]; const double h = half(c); if (s < h + .5 || s > L.total - h - .5) return false; double g = INF; for (int q = 0; q < L.nq; q++) { const Car& o = C[L.q[q]]; if (ab(o.s - s) < h + half(o) + 3) return false; if (o.s < s && s - o.s - h - half(o) < o.v * 1.2) return false; if (o.s > s) g = lo(g, o.s - s - h - half(o) - 2); }
  idle[k] = idle[--nIdle]; c.s = s; c.segP = -1; c.v = lo(limit(L, s, 0, li) * .75, safe(g, 0)); const ways::Line& e = road[L.road].H->ln(li - road[L.road].first); if (e.ctl) c.v = lo(c.v, safe(L.total - s - h, 0)); c.want = .88 + dice() * .24; c.stopFor = INF; c.stopAt = -9; c.next = c.nx1 = c.nx2 = -2; c.from = -1; c.roll = 0; c.thin = 0; if (!L.nq) { L.last = T; L.kin = 0; } onLine(li, ci); return true;
}
void WAY stream(double dt, bool fresh) {
  if (!cam || !nPool) return; const double R = reach, moved = hyp2(camx - rx, camz - rz); if (streamed == 2) { streamed = 1; rx = camx; rz = camz; return; } if (!streamed || moved > R * .4) { for (int c = pool0; c < pool0 + nPool; c++) if (C[c].path >= 0) retire(c); for (int k = 0; k < nRoad; k++) if (road[k].H) { road[k].raw = 1; for (int i = 0; i < road[k].H->nl; i++) road[k].L[i].raw = 1; } streamed = 1; rx = camx; rz = camz; metres = -1; cutAt = T; }
  if (T >= cutAt && T - cutAt < 4) fresh = true; // (just begun, or the camera is suddenly elsewhere: the streets there fill at once, as the ground does)
  if (metres < 0 || recount-- <= 0) { recount = 10; metres = 0; for (int k = 0; k < nRoad; k++) { const Road& r = road[k]; if (!r.H || hyp2(r.H->x - camx, r.H->z - camz) > R + 283) continue; for (int i = 0; i < r.H->nl; i++) { const Lane& L = r.L[i]; if (hyp2(L.cx - camx, L.cz - camz) < R) metres += L.total * r.busy; } } } if (metres <= 0) { rx = camx; rz = camz; return; }
  const double per = lo(perM, nPool * .94 / metres), want = per * metres, have = nPool - nIdle, much = clampd(1 + (want - have) / (want * .1 + 1), 0, 3);
  for (int k = 0; k < nRoad; k++) {
    Road& r = road[k]; if (!r.H) continue; const double qx = hi(0, ab(r.H->x - camx) - 200), qz = hi(0, ab(r.H->z - camz) - 200), fx = ab(r.H->x - camx) + 200, fz = ab(r.H->z - camz) + 200; const double near2 = hyp2(qx, qz), far2 = hyp2(fx, fz); if (near2 > R || (!r.raw && !r.edge && far2 < R - moved - 60)) continue; bool raw = false;
    for (int i = 0; i < r.H->nl; i++) {
      Lane& L = r.L[i]; const double d = hyp2(L.cx - camx, L.cz - camz); if (d - L.r > R) { L.raw = 0; continue; } if (!L.raw && !(L.edge & 2) && d + L.r < R - moved - 45) continue; const int li = r.first + i; const double busy = even ? 1 : weight(r.H->ln(i).cls) * r.busy;
      bool seed = false; if (L.raw) { seed = fresh || !eyed || unseen({L.cx, L.y0, L.cz}, L.r + 10); if (!seed) { raw = true; continue; } L.raw = 0; }
      bool in0 = false; for (double s = dice() * STEP_M - STEP_M; s < L.total; s += STEP_M) { // (a place every so far: it is in reach now; it was)
        V3 p, u; const double at = hi(0, s); point(li, at, p, u, 0); const bool in = hyp2(p.x - camx, p.z - camz) < R * .998, was = !seed && hyp2(p.x - rx, p.z - rz) < R * .998; const bool first = s < 0; double ch = 0;
        if (first && (L.edge & 2)) { in0 = false; continue; } if (!first && in && !was) ch = per * STEP_M * busy; else if (in && !first && !in0) ch = per * busy * L.speed * .6 * dt * much; in0 = in; if (ch > 0 && dice() < ch) spawn(li, at); }
    }
    r.raw = raw;
  }
  rx = camx; rz = camz;
}
double WAY weight(int cls) { static const double W[16] = {1.5, 1.4, 1.35, 1.2, 1, .8, .55, .3, .25, 1, 1, 1, 1, 1, .2, .4}; return W[cls & 15]; }

// ---- the World's place in the module was made again: what is in the old one let go of (lines told by square and number in it), and found again in the new
void WAY movedOut() {
  if (nPool) { pack(false); for (int i = first, n; i >= 0; i = n) { n = lanes[i]->next; if (i >= WAY0) unuse(i); } for (int k = 0; k < nRoad; k++) { hfree(road[k].mem); road[k] = {}; } nRoad = 0; memset(lanes.b, 0, nw * sizeof(Lane*)); nGone = 0; }
  for (int k = 0; k < nNear; k++) if (nearL[k] < WAY0) lanes[nearL[k]]->near = 0; nNear = nFar = nNr = 0; stepped = 0; for (int k = 0; k < nOut; k++) { hfree(out[k].R); out[k].R = 0; out[k].cap = out[k].n = 0; out[k].ver++; } hfree(birds.R); birds.R = 0; birds.cap = birds.n = 0; birds.ver++;
}
void WAY movedIn() { pDirty = 1; for (int k = 0; k < nMove; k++) C[k].segP = -1; if (!nPool) return; roadsAt = -1; ways(false); pack(true); streamed = 2; }
// lines told by square and number in it, and back
void WAY pack(bool in) {
  for (int k = pool0; k < pool0 + nPool; k++) { Car& c = C[k]; double* f[7] = {&c.path, &c.next, &c.nx1, &c.nx2, &c.from, &c.home, &c.fr1}; for (int i = 0; i < 7; i++) { double& v = *f[i]; if (v < 0) continue;
      if (!in) { const Lane* L = v >= WAY0 && v < WAY0 + nw ? lanes[(int)v] : 0; if (!L) { v = i && i < 4 ? -2 : -1; continue; } const Road& r = road[L->road]; v = ((r.a + 2048.0) * 4096 + r.c + 2048) * 65536 + (v - r.first); }
      else { const double q = fl(v / 65536), a = fl(q / 4096) - 2048, c1 = q - fl(q / 4096) * 4096 - 2048; int at = -1; for (int j = 0; j < nRoad; j++) if (road[j].H && road[j].a == a && road[j].c == c1) at = road[j].first + (int)(v - q * 65536); v = at >= 0 ? at : i && i < 4 ? -2 : -1; } }
    if (in) { c.segP = -1; if (c.loose) continue; const i32 p = (i32)c.path; c.path = -1; if (p >= 0 && lanes[p]->nq < lanes[p]->cq) onLine(p, k); } }
  if (in) { nIdle = 0; for (int k = pool0; k < pool0 + nPool; k++) if (C[k].path < 0 && !C[k].loose) retire(k); for (int k = 0; k < nRoad; k++) if (road[k].H) { road[k].raw = 0; for (int i = 0; i < road[k].n; i++) road[k].L[i].raw = 0; } }
}
// where the new roads' cars are, for tests: line, s, v, x, y, z, how thin, what it waits on -> how many
int WAY where(double* o) { int n = 0; for (int k = pool0; k < pool0 + nPool; k++) { Car& c = C[k]; if (c.path < 0) continue; V3 p, d; poseOn((int)c.path, c, p, d); double* q = o + n++ * 12; const Lane& L = *lanes[(int)c.path]; const Road& r = road[L.road]; q[0] = k; q[1] = r.a; q[2] = r.c; q[3] = c.path - r.first; q[4] = c.s; q[5] = c.v; q[6] = p.x; q[7] = p.y; q[8] = p.z; q[9] = c.thin; q[10] = jatan2(d.x, -d.z); q[11] = half(c); } return n; }
#undef WAY
}

// A vehicle being built, or built: its nodes in one list, each after what it's on, all plain numbers. A step adds nodes at the end, takes them off (OFF: it and all
// on it) or gives one another shape; it never writes into a shape, so what a vehicle hasn't changed it shares with every other.
#pragma once
namespace build {
template <class T> struct List { // (stays between calls: on the heap)
  T* p; i32 n, c;
  T& add() { if (n == c) { const int k = c ? c * 2 : 32; T* q = (T*)halloc(k * sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); if (p) hfree(p); p = q; c = k; } memset(&p[n], 0, sizeof(T)); return p[n++]; }
  void end() { if (p) hfree(p); p = 0; n = c = 0; }
};
enum { OFF = 1, SEEN = 2, SHADOWS = 4, SHADED = 8 };
// a shape: float lists by kind (none: not there), corners; own: made for this vehicle, given back with it
enum { S_POS, S_NOR, S_UV, S_UV1, S_COL, S_LIGHT, S_SUN, S_LAMP, S_LISTS };
static const int S_WIDE[S_LISTS] = {3, 3, 2, 2, 3, 4, 4, 4};
struct Shp { const void* a[S_LISTS]; const void* ix; i32 nv, ni, w, own, ver, stored; }; // (own: a bit a list, the corners' last; ver: counts up when its points are written again (a needle, a dent); stored: which of the file's, -1)
struct Nod { double p[3], q[4], s[3]; double W[16]; i32 up, part, kind, shape, paint, how, yes, order, says, nsays, from, name; }; // (W: its place in the vehicle; part: of the design; says, from: what the stored part says of it (model.h), and where that part's nodes begin here)
struct Prt { i32 word, first, n, colour, shown; double M[16]; }; // (its nodes as stored; M: its place)
struct Moves { double x, vx, p, vp, r, vr; i32 set, done; }; // (one piece of a panel: how far it has got)
struct Live { i32 panel, from, node[3]; Moves* m; }; // (a live panel aboard, of the part whose nodes begin at `from`: its needles', screens' and head-up display's nodes, -1 none)
struct Vehicle { List<Nod> N; List<Shp> S; List<Prt> P; List<Live> L; };
static void turnedBy(const double* p, const double* q, const double* s, double* o) { // (three's Matrix4.compose)
  const double x = q[0], y = q[1], z = q[2], w = q[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0]; o[3] = 0; o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1]; o[7] = 0; o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2]; o[11] = 0; o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; o[15] = 1;
}
// every node's place in the vehicle, from node `from` on (one pass: what it's on is before it)
static void placeAll(Vehicle& V, int from = 0) { for (int i = from; i < V.N.n; i++) { Nod& a = V.N.p[i]; double L[16]; turnedBy(a.p, a.q, a.s, L); const double* on = a.up >= 0 ? V.N.p[a.up].W : a.part >= 0 && V.P.p[a.part].first == i ? V.P.p[a.part].M : 0; /* (on nothing, and not its part's first: where it says) */ if (on) painting::onto(on, L, a.W); else memcpy(a.W, L, 128); } }
static bool off(const Vehicle& V, int i) { for (; i >= 0; i = V.N.p[i].up) if (V.N.p[i].how & OFF) return true; return false; }
// a new shape of the vehicle's own: nv points, ni corners, room for the lists asked (a bit each) and 16-bit corners -> which
static int shapeNew(Vehicle& V, int nv, int ni, int lists) { Shp& s = V.S.add(); s.nv = nv; s.ni = ni; s.w = 2; s.stored = -1; s.own = lists | 1 << S_LISTS; for (int k = 0; k < S_LISTS; k++) if (lists >> k & 1) s.a[k] = halloc(nv * S_WIDE[k] * 4 + 16); s.ix = halloc(ni * 2 + 16); return V.S.n - 1; }
}
using namespace build;
#include "live.h"
EX(vehicleNew) Vehicle* vehicleNew() { Vehicle* V = (Vehicle*)halloc(sizeof(Vehicle)); memset(V, 0, sizeof(Vehicle)); return V; }
EX(vehicleEnd) void vehicleEnd(Vehicle* V) { for (int i = 0; i < V->S.n; i++) { Shp& s = V->S.p[i]; if (!s.own) continue; for (int k = 0; k < S_LISTS; k++) if (s.a[k] && s.own >> k & 1) hfree((void*)s.a[k]); if (s.ix && s.own >> S_LISTS & 1) hfree((void*)s.ix); } V->N.end(); V->S.end(); V->P.end(); for (int i = 0; i < V->L.n; i++) if (V->L.p[i].m) hfree(V->L.p[i].m); V->L.end(); hfree(V); }
// part `word` put on at M, its place in the vehicle (a Matrix4's numbers), in a colour: its nodes, its shapes shared; -> its number, -1: no such part, or its shapes aren't here yet (modelWants)
EX(vehiclePart) int vehiclePart(Vehicle* V, int word, int detail, int colour, const double* M) {
  const model::Part* p = F.part(word); if (!p) return -1; const Tree& t = F.T[p->tree[detail]]; const int first = V->N.n, k = V->P.n; Prt& q = V->P.add(); q.word = word; q.first = first; q.n = t.n; q.colour = colour; q.shown = 1; memcpy(q.M, M, 128);
  i32* mine = anew<i32>(F.ns + 1); memset(mine, 0xff, (F.ns + 1) * 4);
  for (int i = 0; i < t.n; i++) { const model::Node& a = F.N[t.first + i]; const Place& h = F.H[t.first + i]; V->N.add(); Nod& o = V->N.p[first + i]; memcpy(o.p, h.p, 80); o.up = a.up < 0 ? -1 : first + a.up; o.part = k; o.kind = a.kind; o.name = a.name; o.how = (a.how & SHOWN ? SEEN : 0) | (a.how & CASTS ? SHADOWS : 0) | (a.how & TAKES ? SHADED : 0); o.yes = a.yes; o.order = a.order; o.says = a.says; o.nsays = a.nsays; o.from = first; o.paint = a.paints > 1 ? F.L[a.paint] : a.paint; o.shape = -1;
    if (a.kind == K_PANEL) { o.paint = F.W[a.paint].paint; o.order = a.order; liveOn(*V, first + i, a.paint, a.paints, first); if (a.shape < 0) continue; } if (a.shape < 0) continue; int& s = mine[a.shape]; if (s < 0) { const Got& g = F.got[a.shape]; if (!g.nv) return -1; s = V->S.n; Shp& x = V->S.add(); for (int c = 0; c < 4; c++) x.a[c] = g.a[c]; x.ix = g.ix; x.nv = g.nv; x.ni = g.ni; x.w = g.w; x.stored = a.shape; } o.shape = s; }
  placeAll(*V, first); return k;
}
EX(vehicleSee) const void* vehicleSee(Vehicle* V, int what, i32* n) { switch (what) { case 0: *n = V->N.n; return V->N.p; case 1: *n = V->S.n; return V->S.p; default: *n = V->P.n; return V->P.p; } }
EX(vehicleSizes) int vehicleSizes(int what) { return what == 0 ? sizeof(Nod) : what == 1 ? sizeof(Shp) : sizeof(Prt); }

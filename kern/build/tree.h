// A vehicle being built, or built: its nodes in one list, each after what it's on, all plain numbers. A step adds nodes at the end, takes them off (OFF: it and all
// on it) or gives one another shape; it never writes into a shape, so what a vehicle hasn't changed it shares with every other.
#pragma once
#include "build/list.h"
namespace build {
enum { OFF = 1, SEEN = 2, SHADOWS = 4, SHADED = 8, JOINT = 16, OPENED = 32, LOOSE = 64 }; // (SHADOWS: one falls from it, unless it's see-through; JOINT: put on by the assembly; OPENED: a skin cut for a canopy; LOOSE: hangs on nothing)
// a shape: float lists by kind (none: not there), corners; own: made for this vehicle, given back with it
enum { S_POS, S_NOR, S_UV, S_UV1, S_COL, S_LIGHT, S_SUN, S_LAMP, S_LISTS };
static const int S_WIDE[S_LISTS] = {3, 3, 2, 2, 3, 4, 4, 4};
struct Shp { const void* a[S_LISTS]; const void* ix; i32 nv, ni, w, own, ver, stored; }; // (own: a bit a list, the corners' last; ver: counts up when its points are written again (a needle, a dent); stored: which of the file's, -1)
struct Nod { double p[3], q[4], s[3]; double W[16]; i32 up, part, kind, shape, paint, how, yes, order, says, nsays, from, name; }; // (W: its place in the vehicle; part: of the design; says, from: what the stored part says of it (model.h), and where that part's nodes begin here)
struct Prt { i32 word, first, n, colour, parent, mirror, seated, seatless, tubs, pad; double* tub; double M[16], pos[3], q[4], scale[3], lin, stand[2]; }; // (its nodes as stored; M: its place, of where it is, how it's turned, its size (lin: as one number); stand: the angles its wheel stands upright at; seated: its canopy joined to its body; seatless: its seats went with its nose; tub: three rings of `tubs` points round the tub under it)
struct Moves { double x, vx, p, vp, r, vr; i32 set, done; }; // (one piece of a panel: how far it has got)
struct Live { i32 panel, from, node[3]; Moves* m; const void* at; }; // (at: its needles' points; a live panel aboard, of the part whose nodes begin at `from`: its needles', screens' and head-up display's nodes, -1 none)
struct PinR { double p[3], t; i32 how, node, a, b; }; struct LinkR { i32 a, b, node, coil; double r, len, L0, R, l0; }; struct AxleR { i32 node, a, b, pad; double up[3]; }; struct SitR { i32 node, part, seat, bars, from, pad; }; /* (seats.h; bars: whose grips a rider holds) */ struct DoorR { i32 part, node[2], well; double axis[2][3], sign[2]; }; // (rig.h)
enum { A_POINT, A_NORMAL, A_UV, A_UV1, A_COLOUR, A_METAL, A_RELIEF, A_MASK, A_LIGHT, A_SUN, A_LAMP, A_LISTS }; /* (drawn.h: a lot's lists; floats, but how a cabin's light gets there: u16, i8, u16) */
struct Lot { i32 paint, per, fold, first, n, nv, ni, w; void *a[A_LISTS], *ix; }; struct Row { i32 node, flip, near, part; }; struct Run { i32 row, vs, vc, is, ic, paint, part; }; struct Solo { i32 node, what, part, live; };
struct Hurt { i32 part, scorched, ver, pad; List<Lot> G; List<Run> E; List<i32> was; }; // (a part knocked about: what it's drawn from now, its own; was: its nodes and the shapes they had)
struct Vehicle { List<Hurt> H; List<Lot> G; List<Row> W; List<Run> E; List<Solo> O; double radius; List<double> R; /* (rivets: [part, point, normal]) */ List<Nod> N; List<Shp> S; List<Prt> P; List<Live> L; List<PinR> K; List<LinkR> J; List<AxleR> X; List<DoorR> D; List<SitR> Q; List<double> C, T; /* (T: what the fitting said it did, fit.h Told: which way each gear leg and exhaust went) */ i32 rod, square, livery, pad; };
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
namespace build { static void undrawn(Vehicle& V); static void hurtEnd(Vehicle& V); }
using namespace build;
#include "build/live.h"
#include "build/paint.h"
#include "build/shop.h"
namespace build { enum { HUD = -2 }; } // (a head-up display's glass is painted with what the page draws)
EX(vehicleNew) Vehicle* vehicleNew(int livery) { Vehicle* V = (Vehicle*)halloc(sizeof(Vehicle)); memset(V, 0, sizeof(Vehicle)); V->livery = livery; return V; }
EX(vehicleEnd) void vehicleEnd(Vehicle* V) { for (int i = 0; i < V->S.n; i++) { Shp& s = V->S.p[i]; if (!s.own) continue; for (int k = 0; k < S_LISTS; k++) if (s.a[k] && s.own >> k & 1) hfree((void*)s.a[k]); if (s.ix && s.own >> S_LISTS & 1) hfree((void*)s.ix); } for (int i = 0; i < V->P.n; i++) if (V->P.p[i].tub) hfree(V->P.p[i].tub); V->R.end(); V->T.end(); V->N.end(); V->S.end(); V->P.end(); for (int i = 0; i < V->L.n; i++) if (V->L.p[i].m) hfree(V->L.p[i].m); V->L.end(); V->K.end(); V->J.end(); V->X.end(); V->D.end(); V->Q.end(); V->C.end(); hurtEnd(*V); undrawn(*V); V->G.end(); V->W.end(); V->E.end(); V->O.end(); hfree(V); }
// part `word` put on at `at`, its place in the vehicle [where, how it's turned (a quaternion), its size three ways], mirrored or not, in a colour: its nodes, its shapes shared; -> its number, -1: no such part, or its shapes aren't here yet (modelWants)
// a place in the design with no part this knows
EX(vehicleGap) void vehicleGap(Vehicle* V) { Prt& p = V->P.add(); p.first = p.parent = p.word = -1; }
EX(vehiclePart) int vehiclePart(Vehicle* V, int word, int detail, int colour, const double* at, int parent, int mirror) {
  const model::Part* p = F.part(word); if (!p) return -1; const Tree& t = F.T[p->tree[detail]]; const int first = V->N.n, k = V->P.n; Prt& q = V->P.add(); q.word = word; q.first = first; q.n = t.n; q.colour = colour; q.parent = parent; q.mirror = mirror; memcpy(q.pos, at, 80); q.lin = fit::cbrt_(at[7] * at[8] * at[9]); const double size[3] = {mirror ? -at[7] : at[7], at[8], at[9]}; turnedBy(q.pos, q.q, size, q.M);
  i32* mine = anew<i32>(F.ns + 1); memset(mine, 0xff, (F.ns + 1) * 4); i32* paints = anew<i32>(F.nc + 1); memset(paints, 0xff, (F.nc + 1) * 4);
  const auto mineOf = [&](int c) { if (paints[c] < 0) { paints[c] = paintStored(c, colour); if (F.C[c].own) paints[c] = paintFrom(paints[c], true); } return paints[c]; }; // (a flame's glow is its own engine's)
  for (int i = 0; i < t.n; i++) { const model::Node& a = F.N[t.first + i]; const Place& h = F.H[t.first + i]; V->N.add(); Nod& o = V->N.p[first + i]; memcpy(o.p, h.p, 80); o.up = a.up < 0 ? -1 : first + a.up; if (i && (a.up < 0 || V->N.p[o.up].how & LOOSE)) o.how = LOOSE; o.part = k; o.kind = a.kind; o.name = a.name; o.how |= (a.how & SHOWN ? SEEN : 0) | (a.how & CASTS ? SHADOWS : 0) | (a.how & TAKES ? SHADED : 0); o.yes = a.yes; o.order = a.order; o.says = a.says; o.nsays = a.nsays; o.from = first; o.shape = -1; if (a.kind != K_PANEL) { const int c = a.paints > 1 ? F.L[a.paint] : a.paint; o.paint = c < 0 ? -1 : mineOf(c); }
    if (a.kind == K_PANEL) { const Panel& w = F.W[a.paint]; o.paint = a.paints == 2 ? HUD : a.paints ? paintScreens(w) : paintTinted(w.paint < 0 ? -1 : mineOf(w.paint), w.how & 2); liveOn(*V, first + i, a.paint, a.paints, first); if (a.shape < 0) continue; } if (a.shape < 0) continue; int& s = mine[a.shape]; if (s < 0) { const Got& g = F.got[a.shape]; if (!g.nv) return -1; s = V->S.n; Shp& x = V->S.add(); for (int c = 0; c < 4; c++) x.a[c] = g.a[c]; x.ix = g.ix; x.nv = g.nv; x.ni = g.ni; x.w = g.w; x.stored = a.shape; } o.shape = s; }
  placeAll(*V, first); return k;
}
#include "build/defs.h"
#include "build/joins.h"
#include "build/fitting.h"
#include "build/cabins.h"
#include "build/seats.h"
#include "build/looks.h"
#include "build/cabinlit.h"
#include "build/drawn.h"
#include "build/motion.h"
#include "build/solid.h"
#include "build/views.h"
#include "build/show.h"
#include "build/knots.h"
EX(vehicleCount) int vehicleCount(const Vehicle* V, int what) { return what ? V->N.n : V->P.n; }
EX(vehicleSee) const void* vehicleSee(Vehicle* V, int what, i32* n) { switch (what) { case 0: *n = V->N.n; return V->N.p; case 1: *n = V->S.n; return V->S.p; case 3: *n = V->G.n; return V->G.p; case 4: *n = V->W.n; return V->W.p; case 5: *n = V->E.n; return V->E.p; case 6: *n = V->O.n; return V->O.p; case 7: *n = V->T.n; return V->T.p; default: *n = V->P.n; return V->P.p; } }
// node k of it: its place in the vehicle; which part of the design's it is; and the node a part begins with (-1: none)
EX(vehiclePlaced) const double* vehiclePlaced(const Vehicle* V, int k) { return V->N.p[k].W; }
EX(vehicleWhose) int vehicleWhose(const Vehicle* V, int k) { return V->N.p[k].part; }
EX(vehicleTop) int vehicleTop(const Vehicle* V, int part) { return V->P.p[part].first; }
// what node k is, drawn by itself: its points, their corners (0: none), how many of each, how many bytes a corner
struct Solid { const float* P; const void* ix; i32 nv, ni, w; };
EX(vehicleSolid) const Solid* vehicleSolid(const Vehicle* V, int k) { const Shp& s = V->S.p[V->N.p[k].shape]; Solid* o = anew<Solid>(1); *o = {(const float*)s.a[S_POS], s.ix, s.nv, s.ni, s.w}; return o; }
EX(vehicleSizes) int vehicleSizes(int what) { return what == 0 ? sizeof(Nod) : what == 1 ? sizeof(Shp) : what == 3 ? sizeof(Lot) : what == 4 ? sizeof(Row) : what == 5 ? sizeof(Run) : what == 6 ? sizeof(Solo) : what == 7 ? sizeof(double) : sizeof(Prt); }

// What stands about a place that is a vehicle's likeness: the planes parked on the airport's apron, the stock boats moored in its marina. Each is stored finished, like the rigs (rigs.h; assets/traffic/stands.bin.gz,
// tools/traffic/stands.mjs), and all of one layer's are drawn as one thing a paint, a stretch of it for each that stands there, culled by itself. A plane's stand-in from afar is the airport's (airport.h apParked).
#pragma once
#include "rigs.h"
#include "airside.h"
#include "movers.h"
#include "raceway.h"
namespace game { namespace standing {
enum { PLANES = 4, SMALL = 3, BIKES_AT = PLANES + SMALL + 1, BIKES = 2 }; // (the file's: the planes, the small boats, the big one, the motorbikes: none in a file from before them)
static const double STANDS[6][3] = {{200, -160, 1.2}, {200, -80, 1.6}, {190, 40, 1.4}, {230, 160, 1.8}, {200, 100, 1.5}, {200, -20, 1.3}}; // (where on the apron, x, z and how it's turned: airside.h paints them, tools/models/airport.mjs services them)
static const double MOORED[4] = {2500, 4000, 6000, 8000}; // (m: how far off a marina's boats are drawn, by tier: past it, specks)
struct One { i32 kind; double at[16]; };
static const u8* FILE_ = 0;
struct Read { const u8* was; Read() : was(rigs::FILE) { rigs::FILE = FILE_; } ~Read() { rigs::FILE = was; } }; // (its records are the rigs')
static int kinds() { Read f; return rigs::head().nRig; }
// one of kind k at (x, y: what it stands or floats on, z), turned by a
static One stood(int k, double x, double y, double z, double a) { const double c = fcos(a), s = fsin(a); return {k, {c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y + rigs::rigOf(k).phase, z, 1}}; }
static const double AWAY[6][3] = {{-414, 40, -1.5708}, {-414, -5, -1.5708}, {-415, -50, -1.5708}, {-489, 90, 2.1}, {-527, 71, -2.79}, {-489, -39, 2.55}}; // (LaGuardia's stands west of its first runway, clear of the airliners' gates)
// the stock design of each kind (designs.cpp's list; tools/traffic/stands.mjs PARKED, and its boats in their order), and of the helicopter that goes about
static const i32 STOCK[BIKES_AT + BIKES] = {2, 0, 4, 7, 18, 19, 21, 20, 15, 16}; static const i32 HELI_STOCK = 9;
static double* gone(const double* q) { q += 10 + (int)q[9] * 3; return (double*)q + 1 + (int)*q * 5; } // (which boats are: placeBuilt.h quay's last)
static const double* standOf(const airport::Airport& A, int i) { return A.real ? AWAY[i] : STANDS[i]; }
static int apron(const airport::Airport& A, One* o) { Read f; for (int i = 0; i < 6; i++) { const double* s = standOf(A, i); o[i] = stood(i % PLANES, s[0], A.y, s[1], s[2]); } return 6; }
// quay: placeBuilt.h's -> its boats (o: room for them all, or 0)
static int moored(const double* q, One* o) {
  if (!q) return 0; Read f; const int small = SMALL, n = (int)q[9]; q += 10 + n * 3; const int m = (int)*q++; if (o) for (int i = 0; i < m; i++, q += 5) o[i] = stood(PLANES + (q[0] < 0 ? small : (int)fl(q[0] * small)), q[1], q[2], q[3], q[4]); return m;
}
// the motorbikes before the pits, between the exotic cars that stand there (cars.h trPlace_ has those): how many (o: room for them, or 0)
static double RIDDEN = 0; // (which are away)
static int bikes(One* o, bool here) {
  if (!FILE_ || !here || kinds() < BIKES_AT + BIKES) return 0; Read f;
  if (o) for (int i = 0; i < 4; i++) { const V3 p = raceway::at(raceway::showX(raceway::SHOWN + i / 2) + (i & 1 ? 1.2 : -1.2), 0, raceway::SHOW_Z); o[i] = stood(BIKES_AT + (i & 1), p.x, p.y, p.z, raceway::SHOW_YAW); } return 4;
}
// what stands about for a flight that begins, all of it there (traffic.h Waits). A: the airport, quay: the marina's, M: what goes about; each 0: none
static void about(Street* S, airport::Airport* A, const double* quay, Movers* M) {
  if (!FILE_) return; const int nP = A && A->y == A->y ? 6 : 0, nB = quay ? moored(quay, 0) : 0, nK = bikes(0, S->raceway != 0), nH = M && M->R[HELI].on ? 1 : 0; One* L = anew<One>(nP + nB + nK + 1); if (nP) { apron(*A, L); A->away = 0; } if (nB) { moored(quay, L + nP); *gone(quay) = 0; } bikes(L + nP + nB, nK > 0); RIDDEN = 0;
  hfree(S->stands); S->stands = (Waits*)halloc((u32)(nP + nB + nK + nH) * sizeof(Waits) + 8); S->nStand = 0; Read f; for (int i = 0; i < nP + nB + nK; i++) {
    const rigs::Rigged& R = rigs::rigOf(L[i].kind); const rigs::Bit* B = rigs::at<rigs::Bit>(R.at); Waits q = {}; q.what = i < nP ? STAND_PLANE : i < nP + nB ? STAND_BOAT : STAND_BIKE; q.stock = STOCK[L[i].kind]; q.bit = i < nP ? i : i < nP + nB ? i - nP : i - nP - nB; if (q.bit > 51) continue; q.away = i < nP ? &A->away : i < nP + nB ? gone(quay) : &RIDDEN; q.x = L[i].at[12]; q.y = L[i].at[13] - R.phase; q.z = L[i].at[14]; q.yaw = jatan2(-L[i].at[2], L[i].at[0]);
    for (int k = 0; k < R.n; k++) { q.hx = hi(q.hx, ab(B[k].box[0]) + B[k].box[3]); q.hz = hi(q.hz, ab(B[k].box[2]) + B[k].box[5]); } S->stands[S->nStand++] = q; }
  if (nH) { Waits q = {}; q.what = STAND_HELI; q.stock = HELI_STOCK; q.gone = 1; q.hx = 1.5; q.hz = 4; S->stands[S->nStand] = q; M->down = S->stands + S->nStand++; }
}
// its planes' stand-ins, told to the airport once
static void afar(airport::Airport& A) {
  if (A.planes.n) return; One o[6]; const int n = apron(A, o); Read f; int m = 0; for (int i = 0; i < n; i++) m += 5 + rigs::rigOf(o[i].kind).nLamp; double *d = anew<double>(m + 1), *w = d;
  for (int i = 0; i < n; i++) { const rigs::Rigged& R = rigs::rigOf(o[i].kind); const double* q = rigs::at<double>(R.lamps); int faces = 0; for (int k = 0; k < R.nLamp; k += 2 + (int)q[k + 1] * 3) faces++; *w++ = o[i].at[12]; *w++ = o[i].at[13]; *w++ = o[i].at[14]; *w++ = standOf(A, i)[2]; *w++ = faces; memcpy(w, q, R.nLamp * 8); w += R.nLamp; }
  apParked(&A, n, d);
}
static int pictures(int from, int to, int* o) { if (!FILE_) return 0; Read f; int n = 0; for (int k = from; k < to; k++) n += rigs::pictures(k, o + n, o, n); return n; }
// n of them, a thing a paint: every piece that wears it, one after another in one list
static void open(Roam& T, const One* L, int n) {
  Read f; rigs::Dresser D(T); if (!n) return; float* M = anew<float>(n * 16); for (int i = 0; i < n * 16; i++) M[i] = (float)L[i / 16].at[i % 16]; T.rowsOf(n, M);
  struct Bits { const rigs::Bit* b; int of; }; Vec<Bits> all; for (int i = 0; i < n; i++) { const rigs::Rigged& R = rigs::rigOf(L[i].kind); const rigs::Bit* B = rigs::at<rigs::Bit>(R.at); for (int k = 0; k < R.n; k++) all.push({B + k, i}); }
  bool* done = azero<bool>(all.n + 1); static const int WIDE[5] = {4, 1, 1, 2, 2};
  const auto alike = [](const rigs::Bit& a, const rigs::Bit& b) { if (a.coat != b.coat) return false; for (int q = 0; q < painting::NA; q++) if (!a.list[q][0] != !b.list[q][0] || (a.list[q][0] && (a.list[q][1] != b.list[q][1] || a.list[q][2] != b.list[q][2] || a.list[q][3] != b.list[q][3]))) return false; return true; };
  for (int i = 0; i < all.n; i++) {
    if (done[i]) continue; const rigs::Bit& first = *all.p[i].b; Vec<int> own, runs; int nv = 0, ni = 0; // (own: the first with each shape)
    for (int k = i; k < all.n; k++) if (!done[k] && alike(first, *all.p[k].b)) { done[k] = true; runs.push(k); bool had = false; for (int q = 0; q < own.n; q++) had |= all.p[own.p[q]].b == all.p[k].b; if (!had) { own.push(k); nv += all.p[k].b->nv; ni += all.p[k].b->ni ? all.p[k].b->ni : all.p[k].b->nv; } }
    painting::Attr A[painting::NA] = {}; u32* ix = anew<u32>(ni + 1); painting::Range *at = anew<painting::Range>(own.n), *R = anew<painting::Range>(runs.n);
    for (int q = 0; q < painting::NA; q++) if (first.list[q][0]) { const int w = first.list[q][1] * WIDE[first.list[q][2]]; u8 *p = (u8*)aalloc((u32)(nv * w + 8)), *o = p; for (int k = 0; k < own.n; k++) { const rigs::Bit& b = *all.p[own.p[k]].b; memcpy(o, rigs::FILE + b.list[q][0], b.nv * w); o += b.nv * w; } A[q] = {p, first.list[q][1], first.list[q][2], first.list[q][3]}; }
    { int v = 0, c = 0; for (int k = 0; k < own.n; k++) { const rigs::Bit& b = *all.p[own.p[k]].b; const int m = b.ni ? b.ni : b.nv; at[k] = {0, v, b.nv, c, m}; const u8* p = rigs::FILE + b.ix; for (int e = 0; e < m; e++) ix[c + e] = (!b.ni ? (u32)e : b.wide == 4 ? ((const u32*)p)[e] : ((const u16*)p)[e]) + (u32)v; v += b.nv; c += m; } }
    double* P = anew<double>(runs.n * 16); float* box = anew<float>(runs.n * 6);
    for (int k = 0; k < runs.n; k++) { const Bits& r = all.p[runs.p[k]]; int q = 0; while (all.p[own.p[q]].b != r.b) q++; R[k] = at[q]; R[k].part = r.of; memcpy(P + k * 16, L[r.of].at, 128); for (int e = 0; e < 3; e++) { box[k * 6 + e] = r.b->box[e] - r.b->box[3 + e]; box[k * 6 + 3 + e] = r.b->box[e] + r.b->box[3 + e]; } }
    const int item = T.vehicle(D.painted(first.coat), A, ix, 4, R, runs.n, P, box, 0, 0, false, UNIT); T.items.p[item].form = AS_PARKED; /* (one after the other: the list may move as it grows) */
  }
}
static bool opened(const u8* f, u32 n) { return rigs::kept(FILE_, f, n); }
// the parked planes: gone where only the area's far form is drawn, and their stand-ins there from PLANES_FAR on
static void planes(Roam& T, airport::Airport& A) { if (!FILE_) return; afar(A); One o[6]; open(T, o, apron(A, o)); T.away = T.F.gone = &A.away; T.F.area = airside::areaOf(A); T.F.park = {{A.park[0], A.park[1], A.park[2]}, airside::PLANES_FAR, 1, 0}; }
static void boats(Roam& T, const double* quay) { if (!FILE_ || !quay) return; One* o = anew<One>(moored(quay, 0) + 1); open(T, o, moored(quay, o)); T.away = gone(quay); T.F.area = {{quay[0], quay[2], quay[1]}, MOORED[roam::tier(T)], 1, 0}; }
static void bikesOut(Roam& T) { One o[4]; const int n = bikes(o, true); if (!n) return; open(T, o, n); T.away = &RIDDEN; const V3 p = raceway::at(0, 0, raceway::SHOW_Z); T.F.area = {{p.x, p.y, p.z}, 260, 1, 0}; } /* (m: a bike is a few pixels from there) */
}
}
// the file, unpacked -> whether it is one.
EX(standsNew) int standsNew(const u8* file, u32 n) { return game::standing::opened(file, n); }
// a flight's: what stands about, told to its traffic once that and what goes about are made; what came of taking one: { its stock design, x, y, z, which way it faces, its number } (0: it is gone, or was never there), and there again
EX(stAbout) int stAbout(game::Street* S, game::airport::Airport* A, const double* quay, game::Movers* M) { areset(); game::standing::about(S, A, quay, M); return S->nStand; }
EX(stTake) const double* stTake(game::Street* S, int i) { using namespace game; static double o[6]; i -= STANDING; if (!S || i < 0 || i >= S->nStand || S->stands[i].gone) return 0; const Waits& q = S->stands[i]; const double v[6] = {(double)q.stock, q.x, q.y, q.z, q.yaw, (double)(i + STANDING)}; memcpy(o, v, sizeof v); S->stood(i, true); if (q.what == STAND_HELI) S->stands[i].gone = GONE_AWAY; return o; }
EX(stBikes) const double* stBikes() { return game::raceway::here() ? &game::standing::RIDDEN : 0; } // (are there motorbikes by the pits: what its layer goes by)
EX(stBack) void stBack(game::Street* S, int i) { if (S) S->stood(i - game::STANDING, false); }
EX(stNear) int stNear(game::Street* S, double x, double y, double z, double ax, double az, int swims) { double d; const int i = S->standingBy({x, y, z}, {ax, 0, az}, game::AT_HAND, swims != 0, d); return i < 0 ? -1 : game::STANDING + i; } // (tests: which someone at x, y, z, looking along ax, az, can get into)
EX(stSay) const double* stSay(const game::Street* S, int i) { static double o[7]; if (i < 0 || i >= S->nStand) return 0; const game::Waits& q = S->stands[i]; const double v[7] = {(double)q.what, (double)q.stock, (double)q.gone, q.x, q.y, q.z, q.yaw}; memcpy(o, v, sizeof v); return o; } // (tests)
// for a test: how many planes and their triangles, how far the lowest of them is off the apron, then the boats', and how far the lowest is under the water
EX(standsSay) double* standsSay(game::airport::Airport* A, const double* quay) {
  using namespace game; using namespace game::standing; double* o = azero<double>(6); if (!FILE_) return o; One* L = anew<One>(moored(quay, 0) + 7);
  for (int s = 0; s < 2; s++) { const int n = s ? moored(quay, L) : A ? apron(*A, L) : 0; const double on = s ? quay ? quay[2] : 0 : A ? A->y : 0; Read f; double low = INF; o[s * 3] = n;
    for (int i = 0; i < n; i++) { const rigs::Rigged& R = rigs::rigOf(L[i].kind); const rigs::Bit* B = rigs::at<rigs::Bit>(R.at); for (int k = 0; k < R.n; k++) { o[s * 3 + 1] += (B[k].ni ? B[k].ni : B[k].nv) / 3; low = lo(low, L[i].at[13] + B[k].box[1] - B[k].box[4] - on); } } o[s * 3 + 2] = s ? -low : low; }
  return o;
}

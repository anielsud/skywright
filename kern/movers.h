// What goes about on its own round you (src/moversK.js puts it in; what each looks like is src/traffic.js's): the boats on their
// circles, the helicopter between town and airport, the plane in the circuit; and a city's traffic lights (src/signals.js).
//  - all of a flight's boats, helicopter and plane are one block of numbers (Movers), so it can be taken whole into another module when
//    the World's is made again
//  - the circuit is a table of where the plane is and how it's turned at even steps round it, worked out once
//  - a Rig is a thing drawn in pieces: each piece's matrix is what the renderer takes, written from the thing's pose, the piece's
//    place in it and how far what it's on has spun; which form (near, far) is drawn is worked out here too
//  - the lights are dealt again when the camera has moved REDEAL m, and between only the lamps that change are written
#pragma once
#include "traffic.h"
namespace game {
enum { HELI, PLANE, RIGS }; enum { NEAR_ = 1, FAR_ = 2 };
static const int PIECES = 48, BOATS = 8, LAPS = 1024;
static const double BOAT_FAR = 1500; // (m: past it a boat goes on round its circle 4 times a second, no wake)
struct M34 { double m[12]; }; // (rows)
static M34 times(const M34& a, const M34& b) { M34 o; for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) o.m[i * 4 + j] = a.m[i * 4] * b.m[j] + a.m[i * 4 + 1] * b.m[4 + j] + a.m[i * 4 + 2] * b.m[8 + j] + (j == 3 ? a.m[i * 4 + 3] : 0); return o; }
static M34 poseOf(V3 p, Qt q) { const V3 X = rot({1, 0, 0}, q), Y = rot({0, 1, 0}, q), Z = rot({0, 0, 1}, q); return {{X.x, Y.x, Z.x, p.x, X.y, Y.y, Z.y, p.y, X.z, Y.z, Z.z, p.z}}; }
static void columns(const M34& a, float* o) { for (int c = 0; c < 4; c++) { for (int r = 0; r < 3; r++) o[c * 4 + r] = (float)a.m[r * 4 + c]; o[c * 4 + 3] = c == 3; } }
// a piece: its place = the thing's pose x A x a turn of `spin` about an axis x B (axis -1: A alone); when: in which forms it's drawn
struct Piece34 { M34 A, B; i32 axis, spin, when, pad; };
struct Rig {
  V3 p; Qt q; double spin[2], dist; i32 far, n, on, pad; Piece34 P[PIECES]; float M[PIECES][16];
  // k: how much nearer the camera's field of view brings things; 5% either way, so that it doesn't flicker at the line
  void draw(V3 cam, double k) {
    const double d = len(p - cam) * k; far = far ? d > dist * 0.95 : d > dist * 1.05; const M34 T = poseOf(p, q);
    for (int i = 0; i < n; i++) { const Piece34& c = P[i]; if (!(c.when & (far ? FAR_ : NEAR_))) continue; M34 m = times(T, c.A); if (c.axis >= 0) { V3 a = {(double)(c.axis == 0), (double)(c.axis == 1), (double)(c.axis == 2)}; m = times(times(m, poseOf({0, 0, 0}, turnAbout(a, spin[c.spin]))), c.B); } columns(m, M[i]); }
  }
};
struct Boat { double cx, cz, r, a, sp, x, y, z, yaw, roll, acc, mast; };
struct Heli { V3 a, b; double t, land, round; }; // (round: there and back, s)
struct Movers {
  i32 nB, nPuff, moved, placed; double water; Boat B[BOATS]; Heli H; double lap, lapLen; double L[LAPS + 1][7]; Rig R[RIGS]; double puff[BOATS][4]; float T[BOATS][16]; Out sails;

  // each boat's row of the parts table, and its sail (placed: how often)
  void place() {
    if (!moved) return; moved = 0; placed++; Street::open(sails); for (int i = 0; i < nB; i++) { const Boat& b = B[i]; const double c = fcos(b.yaw), s = fsin(b.yaw), k = fcos(b.roll), t = fsin(b.roll);
      const M34 m = {{k * c, -t * c, s, b.x, t, k, 0, b.y, -k * s, t * s, c, b.z}}; columns(m, T[i]); if (b.mast != 0) { float f[12]; for (int j = 0; j < 12; j++) f[j] = (float)m.m[j]; Street::put(sails, f, 1, 1, 1); } } Street::shut(sails);
  }
  // how near the nearest is
  double nearest(V3 p) const { double n = INF; for (int i = 0; i < nB; i++) { const V3 d = V3{B[i].x, B[i].y, B[i].z} - p; n = lo(n, dot(d, d)); } return sq(n); }
  void boats(double dt, double now, const V3* cam) {
    nPuff = 0; for (int i = 0; i < nB; i++) {
      Boat& b = B[i]; const bool far = cam && (b.x - cam->x) * (b.x - cam->x) + (b.z - cam->z) * (b.z - cam->z) > BOAT_FAR * BOAT_FAR; double t = dt; if (far) { b.acc += dt; if (b.acc < 0.25) continue; t = b.acc; } b.acc = 0; b.a += b.sp * t;
      const double x = b.cx + fcos(b.a) * b.r, z = b.cz + fsin(b.a) * b.r; if (todayAt(x, z) > -3) { b.sp = -b.sp; continue; } // (shallow: back the way it came)
      const double dx = x - b.x, dz = z - b.z; b.x = x; b.z = z; b.y = water + fsin(now / 700 + b.a) * 0.15; if (dx * dx + dz * dz > 1e-6) b.yaw = jatan2(-dx, -dz); b.roll = fsin(now / 900 + b.r) * 0.04; moved = 1;
      if (cam && !far && rnd() < 0.5) { double* q = puff[nPuff++]; q[0] = b.x + fsin(b.yaw) * 5; q[1] = b.z + fcos(b.yaw) * 5; q[2] = rnd() - 0.5; q[3] = rnd() - 0.5; }
    }
  }
  // up, across, down and a wait, then back
  void heli(double dt) {
    Rig& r = R[HELI]; if (!r.on) return; H.t += dt; const double u = modd(H.t, H.round) / H.round, leg = u < 0.5 ? u * 2 : (u - 0.5) * 2; const V3 f = u < 0.5 ? H.a : H.b, g = u < 0.5 ? H.b : H.a, d = g - f;
    const double k = clampd((leg - 0.15) / 0.7, 0, 1), e = k * k * (3 - 2 * k), up = fsin(clampd((leg - 0.05) / 0.9, 0, 1) * 3.141592653589793), h = todayAt(f.x + d.x * e, f.z + d.z * e);
    r.p = {f.x + d.x * e, hi(h, f.y + d.y * e) + 2 + up * 160, f.z + d.z * e}; r.q = mul(turnAbout({0, 1, 0}, jatan2(-d.x, -d.z)), turnAbout({1, 0, 0}, -0.15 * fsin(k * 3.141592653589793)));
    r.spin[0] = modd(r.spin[0] + dt * (leg > 0.03 && leg < 0.97 ? 30 : 6), TURN_); r.spin[1] = modd(r.spin[1] + dt * 50, TURN_); H.land = r.p.y - h < 250 ? 1 : 0;
  }
  void plane(double dt) {
    Rig& r = R[PLANE]; if (!r.on) return; lap += 52 * dt / lapLen; lap -= fl(lap); const double s = lap * LAPS; const int i = (int)s; const double t = s - i; const double *a = L[i], *b = L[i + 1]; double v[7]; const double sg = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
    for (int k = 0; k < 7; k++) v[k] = a[k] + ((k < 3 ? b[k] : b[k] * sg) - a[k]) * t; r.p = {v[0], v[1], v[2]}; r.q = unit(Qt{v[3], v[4], v[5], v[6]}); r.spin[0] = modd(r.spin[0] + dt * 120, TURN_);
  }
  static constexpr double TURN_ = 6.283185307179586;
};
EX(mvNew) Movers* mvNew(const Movers* was, double water) { Movers* M = (Movers*)halloc(sizeof(Movers)); if (was) memcpy(M, was, sizeof *M); else { memset(M, 0, sizeof *M); M->water = water; } M->sails = {}; M->sails.r = 0; M->moved = 1; M->placed++; return M; }
EX(mvBoats) int mvBoats(const Movers* M) { return M->nB; }
EX(mvSize) int mvSize() { return sizeof(Movers); }
EX(mvEnd) void mvEnd(Movers* M) { hfree(M->sails.R); hfree(M); }
EX(mvBoat) void mvBoat(Movers* M, double x, double z, double r, double a, double sp, int mast) { if (M->nB == BOATS) return; M->B[M->nB++] = {x, z, r, a, sp, x, M->water, z, 0, 0, 0, (double)mast}; M->moved = 1; }
EX(mvHeli) void mvHeli(Movers* M, double ax, double ay, double az, double bx, double by, double bz) { M->H = {{ax, ay, az}, {bx, by, bz}, 0, 0, hi(120, 2 * 1.5 / 0.7 * hyp2(bx - ax, bz - az) / 65)}; /* (a minute a leg, longer where the town is far: 65 m/s at its fastest, halfway) */ M->R[HELI].on = 1; }
// at: LAPS places round the circuit, 7 numbers each (x, y, z, and how it's turned there), length m round
EX(mvLap) void mvLap(Movers* M, const double* at, double length) { memcpy(M->L, at, LAPS * 56); memcpy(M->L[LAPS], at, 56); M->lapLen = length; M->R[PLANE].on = 1; }
// (tests) how many pieces a rig has; its pieces told one by one, as rigs.h does of its file: A, B (12 numbers each, rows) and n: axis, spin, when, 3 each; dist: from where on its far form is drawn
EX(mvPieces) int mvPieces(const Movers* M, int k) { return M->R[k].n; }
EX(mvRig) void mvRig(Movers* M, int k, const double* d, const i32* n, int c, double dist) { Rig& R = M->R[k]; R.n = c < PIECES ? c : PIECES; R.dist = dist; for (int i = 0; i < R.n; i++) { Piece34& P = R.P[i]; memcpy(&P.A, d + i * 24, 96); memcpy(&P.B, d + i * 24 + 12, 96); P.axis = n[i * 3]; P.spin = n[i * 3 + 1]; P.when = n[i * 3 + 2]; } }
// a frame: -> how many puffs of wake (mvAt 0: x, z and the way they go, 4 each)
EX(mvStep) int mvStep(Movers* M, double dt, double now, int cam, double x, double y, double z) { const V3 c = {x, y, z}; M->boats(dt, now, cam ? &c : 0); M->heli(dt); M->plane(dt); return M->nPuff; }
// puffs, the boats, and for the tests what is drawn (things.h): the boats' rows, the sails (Out), the helicopter's and the plane's matrices, the circuit; O: where the helicopter (0..2) and the plane (4..6) are, whether the helicopter's light is on (3)
EX(mvPlace) void mvPlace(Movers* M) { M->place(); }
EX(mvDraw) int mvDraw(Movers* M, int k, double x, double y, double z, double wide) { M->R[k].draw({x, y, z}, wide); return M->R[k].far; }
EX(mvAt) uptr mvAt(Movers* M, int q) { switch (q) { case 0: return (uptr)M->puff; case 1: return (uptr)M->B; case 2: return (uptr)M->T; case 3: return (uptr)&M->sails; case 4: return (uptr)M->R[HELI].M; case 5: return (uptr)M->R[PLANE].M; case 6: return (uptr)M->L; } put(FL.O, M->R[HELI].p); FL.O[3] = M->H.land; put(FL.O + 4, M->R[PLANE].p); return 0; }

// ---- a city's traffic lights: a pole on a corner of each crossroads near the camera, over each way in an arm and a head of three lamps
static const double GO = 18, AMBER = 3, ALL_RED = 2, CYCLE = 2 * (GO + AMBER + ALL_RED), LIGHTS_R = 450, REDEAL = 60;
static const int LEGS = 8, POLES = 220, TARMAC_ = 2, KERB_ = 3; // (the last two: src/layout/format.js KIND)
struct Cross { double x, z, off, px, py, pz; i32 placed, n; float yaw[LEGS]; u8 group[LEGS]; ways::Joint j; i32 on; }; // (on: a post of the new roads', ways.h: its junction j)
// (the junctions as src/signals.js has them: x, y, z and the place in the cycle, 4 each; the corner its pole stands on, NaN: none; its ways in from first on, a heading and a group each)
struct Crossings { double *at, *corner; i32* first; float* yaw; u8* group; };
struct Lights {
  Crossings J; i32 laid; // (laid: there is a baked layout, whose kerbs the poles stand past)
  // a pole's place: the corner, or with none 9 m out; where the layout is in, out from the junction's middle through that corner to its kerb (its tarmac's and kerb's end), 1.2 m past it, on its surface
  void place(int i) {
    static constexpr double PAST = 1.2; Cross& c = C[i]; const double* a = J.at + i * 4; const int f = J.first[i], m = J.first[i + 1] - f; c.n = m < LEGS ? m : LEGS; for (int k = 0; k < c.n; k++) { c.yaw[k] = J.yaw[f + k]; c.group[k] = J.group[f + k]; }
    c.px = J.corner[i * 2]; c.pz = J.corner[i * 2 + 1]; c.py = a[1]; c.placed = 1; if (c.px != c.px) { const double y0 = m ? J.yaw[f] : 0; c.px = a[0] - fsin(y0 + 0.8) * 9; c.pz = a[2] - fcos(y0 + 0.8) * 9; } if (!laid) return;
    const double dx = c.px - a[0], dz = c.pz - a[2], l = hyp2(dx, dz); const auto kind = [](double x, double z) { return m_street(Q_KIND, x, z, 0, 0); };
    if (l > 0.5 && kind(a[0], a[2]) >= 0) { const double ux = dx / l, uz = dz / l; double e = -1; bool was = false; for (double s = 0; s < l + 12; s += 0.1) { const double k = kind(a[0] + ux * s, a[2] + uz * s); if (k < 0) break; if (k == TARMAC_ || k == KERB_) was = true; else if (was) { e = s; break; } }
      if (e > 0 && ab(e + PAST - l) > 0.5) { c.px = a[0] + ux * (e + PAST); c.pz = a[2] + uz * (e + PAST); } }
    const double y = m_street(Q_SURF, c.px, c.pz, 0, 0); if (y == y) c.py = y;
  }
  void again(double x0, double z0, double x1, double z1) { for (int i = 0; i < n; i++) { Cross& c = C[i]; if (c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1) { c.placed = 0; dealt = 0; } } }
  int show(double x, double z, double t, double now) { const int m = pick(x, z); for (int k = 0; k < m; k++) if (near[k] < n && !C[near[k]].placed) place(near[k]); clock = now; return draw(t); }
  Cross* C; i32 n, nNear, dealt, ways; double ax, az, clock; Cross N[POLES]; i32 near[POLES]; // (near: of C, or, from n on, of N: those near of the new roads'; ways: which of their squares were in; clock: ways.h's)
  Cross& at(int k) { return near[k] < n ? C[near[k]] : N[near[k] - n]; }
   u8 lit[POLES * LEGS]; Out o[4]; // (poles, arms, heads, lamps)
  void turned(Out& t, V3 p, double yaw) { const float c = (float)fcos(yaw), s = (float)fsin(yaw), m[12] = {c, 0, s, (float)p.x, 0, 1, 0, (float)p.y, -s, 0, c, (float)p.z}; Street::put(t, m, 1, 1, 1); }
  // the crossroads near the camera, nearest first -> how many of them, or -1: as they were
  int pick(double x, double z) {
    if (dealt && ways == MAP.wayed && (x - ax) * (x - ax) + (z - az) * (z - az) <= REDEAL * REDEAL) return -1; ways = MAP.wayed; ax = x; az = z; dealt = 0; areset(); struct D { double d; i32 i; const ways::Head* h; }; Vec<D> V;
    for (int i = 0; i < n; i++) { const double dx = C[i].x - x, dz = C[i].z - z, d = dx * dx + dz * dz; if (d < LIGHTS_R * LIGHTS_R && !squares::brings(2, C[i].x, C[i].z)) V.push({d, i, 0}); }
    for (double c = fl((z - LIGHTS_R) / squares::SIDE_M); c * squares::SIDE_M < z + LIGHTS_R; c++) for (double a = fl((x - LIGHTS_R) / squares::SIDE_M); a * squares::SIDE_M < x + LIGHTS_R; a++) if (const ways::Head* h = placed::here((int)a, (int)c) ? 0 : ways::at((int)a, (int)c)) /* (where the signals are parts, parts.h, those are the ones) */ for (int i = 0; i < h->np; i++) { const ways::Post& p = h->of<ways::Post>(h->post)[i]; const double dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < LIGHTS_R * LIGHTS_R && p.n) V.push({d, i, h}); }
    msort(V.p, V.n, [](const D& a, const D& b) { return a.d < b.d; }); nNear = V.n < POLES ? V.n : POLES; for (int k = 0; k < nNear; k++) { if (!V[k].h) { near[k] = V[k].i; continue; } near[k] = n + k; const ways::Head& h = *V[k].h; const ways::Post& p = h.of<ways::Post>(h.post)[V[k].i]; Cross& c = N[k]; c = {}; c.j = h.jt(p.joint); c.x = c.j.x; c.z = c.j.z; c.px = p.x; c.py = p.y; c.pz = p.z; c.placed = c.on = 1; c.n = p.n < LEGS ? p.n : LEGS; for (int q = 0; q < c.n; q++) { const ways::Lamp& l = h.of<ways::Lamp>(h.lamp)[p.head + q]; c.yaw[q] = l.yaw; c.group[q] = l.group; } } return nNear;
  }
  // THE NEW ROADS' SIGNALS ARE PUT UP HERE, and nowhere else: a post at p (its foot), its arm reaching over the road towards the junction (in), its heads c.n at the arm's end, each
  // facing c.yaw (degrees, 0 north, 90 east). o: poles, arms, heads, lamps (three a head, red first: lit by draw, which counts on them)
  void post(const Cross& c, V3 p, double in) {
    turned(o[1], p, in); const V3 end = {p.x + fsin(in) * 3, p.y, p.z + fcos(in) * 3}; for (int h = 0; h < c.n; h++) { const double y = PI - c.yaw[h] * PI / 180, s = fsin(y), q = fcos(y); const V3 e = {end.x + s * .22, end.y, end.z + q * .22}; turned(o[2], {e.x - s * 3, e.y, e.z - q * 3}, y); for (int l = 0; l < 3; l++) turned(o[3], {e.x, e.y + 4.75 - l * 0.33, e.z}, y); }
  }
  void light(float* r, int s) { static const float K[3][3] = {{3, 0.06f, 0.06f}, {3, 1.6f, 0.06f}, {0.06f, 3, 1.6f}}; for (int k = 0; k < 3; k++) for (int c = 0; c < 3; c++) r[k * 16 + 12 + c] = k == s ? K[k][c] : 0.06f; }
  static int stateOf(const Cross& c, int h, double t, double clock) { if (c.on) return ways::light(c.j, c.group[h], clock); const double q = modd(t + c.off + (c.group[h] ? GO + AMBER + ALL_RED : 0), CYCLE); return q < GO ? 2 : q < GO + AMBER ? 1 : 0; }
  // -> whether anything changed
  int draw(double t) {
    int any = 0; if (!dealt) { for (Out& q : o) Street::open(q); for (int k = 0; k < nNear; k++) { const Cross& c = at(k); const V3 p = {c.px, c.py, c.pz}; turned(o[0], p, 0); const double in = jatan2(c.x - c.px, c.z - c.pz); if (c.on) { post(c, p, in); continue; }
      for (int h = 0; h < c.n; h++) { const double y = c.yaw[h] + 3.141592653589793, s = fsin(y), q = fcos(y); turned(o[1], p, in); turned(o[2], p, y); for (int l = 0; l < 3; l++) turned(o[3], {p.x + s * 3, p.y + 4.75 - l * 0.33, p.z + q * 3}, y); } }
      dealt = any = 1; memset(lit, 255, sizeof lit); }
    int s = 0, ch = 0; for (int k = 0; k < nNear; k++) { const Cross& c = at(k); for (int h = 0; h < c.n; h++, s++) { const int v = stateOf(c, h, t, clock); if (lit[s] != v) { lit[s] = (u8)v; light(o[3].R + s * 48, v); ch = 1; } } }
    if (any) for (Out& q : o) Street::shut(q); else if (ch) o[3].ver++; return any || ch;
  }
};
// n crossroads, each list its own from now on
EX(sgNew) Lights* sgNew(int n, double* at, double* corner, i32* first, float* yaw, u8* group, int laid) { AtHome h; Lights* L = (Lights*)halloc(sizeof(Lights)); memset(L, 0, sizeof *L); L->n = n; L->J = {at, corner, first, yaw, group}; L->laid = laid; L->C = (Cross*)halloc(n * sizeof(Cross) + 16); memset(L->C, 0, n * sizeof(Cross)); for (int i = 0; i < n; i++) { L->C[i].x = at[i * 4]; L->C[i].z = at[i * 4 + 2]; L->C[i].off = at[i * 4 + 3]; } return L; }
EX(sgEnd) void sgEnd(Lights* L) { for (Out& o : L->o) hfree(o.R); hfree(L->C); void* J[] = {L->J.at, L->J.corner, L->J.first, L->J.yaw, L->J.group}; for (void* p : J) hfree(p); hfree(L); }
EX(sgShow) int sgShow(Lights* L, double x, double z, double t, double clock) { return L->show(x, z, t, clock); }
EX(sgPole) void sgPole(Lights* L, int i) { if (!L->C[i].placed) L->place(i); put(FL.O, {L->C[i].px, L->C[i].py, L->C[i].pz}); } // (where a crossroads' pole stands: tests)
EX(sgOut) Out* sgOut(Lights* L, int k) { return L->o + k; } // (the tests')
}

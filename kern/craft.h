// A vehicle as it's drawn: its tree of pieces, what moves each of them, and where that puts every one (kern/vessel.h puts it in, from what kern/build/motion.h says).
//  - a Node is a piece's place on what carries it; the list has a piece after what it's on, so one pass places them all, and only
//    those that moved, or are on something that did, are worked out again
//  - a Drive moves nodes from the vehicle's own block of numbers (kern/flight.h: the same doubles the physics steps), nothing between
//  - a Link is a unit piece stretched between two points of other pieces (a car's arms, springs and shafts), an axle a node laid between two
//  - a Row is one drawn mesh: its matrix as the renderer's table of parts has it, written only when it changed; out of sight: nought
#pragma once
#include "movers.h"
#include "record.h"
namespace game { namespace craft { // (its own names)
enum { TURN_Q, TURN_E, WHOLE, TURN_Z }; // (how a node is turned: a quaternion, three angles x then y then z, its matrix given, or the angles z then y then x)
enum { SEEN = 1, ON = 2, AWAY = 8, HELD = 8 }; // (its own; on: still on the vehicle; away: broken off it, lying where it's put. held, of how it's turned: put there by the page, whatever moves it)
enum { D_SURF, D_PROP, D_FAN, D_STRUT, D_WHEEL, D_FIXED, D_SPIKE, D_SLAT, D_SPOIL, D_DOOR, D_WELL, D_MOTOR, D_FORK, D_ARM, D_AXLE };
enum { G_DT, G_GEAR, G_FLAPS, G_MACH, G_GROUND, G_STICK }; // (a frame's own: gearT, spoilers up on the ground, the stick a fork with no wheel follows)
struct Nd { V3 p, e; Qt q; V3 s; i32 up, how, is, act, ch, own; M34 L, W; }; // (act: it and all it's on are seen and on; ch: placed anew this frame; own: its place changed)
struct Drv { i32 kind, node, at, part, n[8]; double k[24]; };
struct Pin { i32 how, node, a, b; V3 p; double t; }; // (how: 0 a point on a node, 1 on what the node's on, only shifted as it is, 2 between pins a and b)
struct Lnk { i32 a, b, node, coil; double r, len, L0; };
struct Glow { i32 what, part, how, pad; };
// (what is lit by the vehicle's state: a solo of kind what (SOLO_FLAME, CORE, BULB) on the part it is k-th of, how: a white bulb. Out, 4 each: whether this frame said, how clear, a flame's length, shown)
enum { GLOW_FLAME = 1, GLOW_CORE = 2, GLOW_BULB = 3 };
struct Row { i32 node, flip, slot, on; }; // (on: 1 drawn, 2 only from near)
static M34 linear(Qt q, V3 p, V3 s) {
  const double x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z, xx = q.x * x2, xy = q.x * y2, xz = q.x * z2, yy = q.y * y2, yz = q.y * z2, zz = q.z * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
  return {{(1 - (yy + zz)) * s.x, (xy - wz) * s.y, (xz + wy) * s.z, p.x, (xy + wz) * s.x, (1 - (xx + zz)) * s.y, (yz - wx) * s.z, p.y, (xz - wy) * s.x, (yz + wx) * s.y, (1 - (xx + yy)) * s.z, p.z}};
}
static Qt turned(V3 e, double g) { const double a = fcos(e.x / 2), b = fcos(e.y / 2), c = fcos(e.z / 2), x = fsin(e.x / 2), y = fsin(e.y / 2), z = fsin(e.z / 2); return {x * b * c + g * a * y * z, a * y * c - g * x * b * z, a * b * z + g * x * y * c, a * b * c - g * x * y * z}; } // (g: 1 x, y, z; -1 z, y, x)
static Qt fromTo(V3 a, V3 b) { double r = dot(a, b) + 1; Qt q; if (r < 2.220446049250313e-16) { q = ab(a.x) > ab(a.z) ? Qt{-a.y, a.x, 0, 0} : Qt{0, -a.z, a.y, 0}; } else { const V3 c = cross(a, b); q = {c.x, c.y, c.z, r}; } return unit(q); }
static inline V3 on(const M34& a, V3 v) { const double* m = a.m; return {m[0] * v.x + m[1] * v.y + m[2] * v.z + m[3], m[4] * v.x + m[5] * v.y + m[6] * v.z + m[7], m[8] * v.x + m[9] * v.y + m[10] * v.z + m[11]}; }
static inline double ease(double t) { t = clampd(t, 0, 1); return t * t * (3 - 2 * t); }
struct Craft {
  i32 nN, nD, nP, nL, nR, texels, across; u32 dice; Nd* N; Drv* D; Pin* P; Lnk* L; Row* R; float* T; // (dice: its own chance; T: the table, `across` rows' matrices to a line of it)
  i32 far, pad2; double clear; // (far: from far off; how clear a prop's disc is: the last one asked for, craftAt)
  double toss() { dice ^= dice << 13; dice ^= dice >> 17; dice ^= dice << 5; return dice / 4294967296.0; }
  bool live(int part) const { return part < 0 || (N[part].is & (ON | AWAY)) == ON; }
  void put(int i, V3 p) { Nd& a = N[i]; if (a.p.x != p.x || a.p.y != p.y || a.p.z != p.z) { a.p = p; a.own = 1; } }
  void euler(int i, int axis, double v) { Nd& a = N[i]; double& x = axis == 0 ? a.e.x : axis == 1 ? a.e.y : a.e.z; if (x != v) { x = v; a.own = 1; } }
  void quat(int i, Qt q) { Nd& a = N[i]; if (a.q.x != q.x || a.q.y != q.y || a.q.z != q.z || a.q.w != q.w) { a.q = q; a.own = 1; } }
  void show(int i, bool v) { Nd& a = N[i]; a.is = v ? a.is | SEEN : a.is & ~SEEN; }
  i32 nG; Glow* G; double* Go;
  // an engine's flame and its hot core as it burns, and the wingtip lamps (a white one: a strobe); a part that has come off keeps what it had
  void glows(const double* d, const i32* n) {
    if (!nG) return; const Vehicle A = vehicleAt((double*)d, n); for (int i = 0; i < nG; i++) Go[i * 4] = 0;
    for (int e = 0; e < A.ne; e++) { const Eng& E = A.En[e]; const int k = (int)E.part; if (!A.P[k].alive) continue; bool seen = false, lit = false;
      for (int i = 0; i < nG; i++) if (G[i].part == k && G[i].what == GLOW_FLAME) { double* o = Go + i * 4; o[0] = 1; o[1] = E.flame; o[2] = 0.8 + 0.3 * E.flare; o[3] = seen = E.flame > 0.02; lit = true; }
      if (lit) for (int i = 0; i < nG; i++) if (G[i].part == k && G[i].what == GLOW_CORE) { double* o = Go + i * 4; o[0] = 1; o[1] = E.core; o[3] = seen; } }
    for (int i = 0; i < nG; i++) if (G[i].what == GLOW_BULB && A.P[G[i].part].alive) { double* o = Go + i * 4; o[0] = 1; o[3] = !G[i].how || rest(A.h.time, 1.2) < 0.08; }
  }
  static double rest(double x, double m) { double k = m; while (k * 2 <= x) k *= 2; for (; k >= m; k /= 2) if (x >= k) x -= k; return x; } // (x % m, exactly: each step is)
  double aim(int i, V3 from, V3 to) { put(i, from); const V3 d = to - from; const double l = len(d); if (l > 1e-6) quat(i, fromTo({0, 1, 0}, d * (1 / l))); return l; }

  void drive(const double* f, const i32* n, const double* g, const i32* kids) {
    const double dt = g[G_DT], quick = lo(1, dt * 4);
    for (int i = 0; i < nD; i++) {
      Drv& d = D[i]; double* k = d.k; if (!live(d.part)) continue;
      switch (d.kind) {
        case D_SURF: euler(d.node, 0, k[0] != 0 ? f[d.at] : mix(N[d.node].e.x, f[d.at], lo(1, dt * 12))); break; // (k: at once)
        case D_PROP: { // (n: its blades, in kids; k: how far it has turned; how clear its disc is)
          const Eng& e = *(const Eng*)(f + d.at); const int t = (int)e.type; const bool rotor = t == 4 || t == 5; const double rps = t == 0 ? e.rpm / 60 : t == 4 ? e.rpm / 300 * e.spoolT : t == 5 ? e.rpm / 60 * e.spoolT : 0;
          k[0] += rps * Movers::TURN_ * dt * e.spinDir * (e.electric != 0 ? 0.3 : 1); euler(d.node, 2, k[0]); const double fast = rotor ? clampd(e.spoolT * 1.2 - 0.2, 0, 1) : clampd((e.rpm - 500) / 1200, 0, 1);
          k[1] = fast * 0.14; for (int j = 0; j < d.n[1]; j++) show(kids[d.n[0] + j], fast < 0.85 || toss() < 0.3); } break;
        case D_FAN: euler(d.node, 2, N[d.node].e.z + (((const Eng*)(f + d.at))->spoolT * 40 + 0.5) * dt); break;
        case D_STRUT: euler(d.node, 0, 0); euler(d.node, 2, 0); euler(d.node, d.n[0], (1 - g[G_GEAR]) * 1.5707963267948966 * k[0]); show(d.node, g[G_GEAR] > 0.02); break;
        case D_WHEEL: { // (n: its wheels, in kids, which wheel it is, whether they turn; k: the part's size, which way it steers)
          const Wheel& w = *(const Wheel*)(f + d.at); const V3 p = N[d.node].p; put(d.node, {p.x, (-w.len + w.comp) / k[0], p.z}); if (d.n[3]) for (int j = 0; j < d.n[1]; j++) euler(kids[d.n[0] + j], 0, -w.spin);
          if (w.steer != 0) { Vehicle A = vehicleAt((double*)f, n); euler(d.node, 1, Flight(A).steerAngle(d.n[2]) * k[1]); } } break;
        case D_FIXED: put(d.node, N[d.n[0]].p); euler(d.node, 1, N[d.n[0]].e.y); break;
        case D_SPIKE: { const V3 p = N[d.node].p; put(d.node, {p.x, p.y, k[0] * ease((g[G_MACH] - 1.6) / 1.6)}); } break;
        case D_SLAT: k[1] = mix(k[1], g[G_FLAPS] > 0 ? 1 : 0, quick * 0.6); put(d.node, {0, -0.022 * k[0] * k[1], -0.05 * k[0] * k[1]}); break;
        case D_SPOIL: { const double roll = d.at >= 0 ? hi(0, -f[d.at]) * 1.6 : 0; euler(d.node, 0, mix(N[d.node].e.x, -hi(g[G_GROUND] * 0.9, roll), quick * 2)); } break;
        case D_DOOR: quat(d.node, turnAbout({k[0], k[1], k[2]}, k[3] * ease(g[G_GEAR] / 0.2) * 1.55)); break;
        case D_WELL: show(d.node, ease(g[G_GEAR] / 0.2) > 0.02); break;
        case D_MOTOR: { const double y = N[d.node].e.y; euler(d.node, 1, y + (((const Eng*)(f + d.at))->steer * k[0] - y) * 0.3); } break;
        // a bike's fork: turned about its raked stem, the lower legs slid up it. n: the wheels its wheel is of (-1: none, it follows the stick), the slide, what spins; k: the rake, the length, its cosine, the travel
        case D_FORK: { double comp = 0, steer = clampd(-g[G_STICK] * 0.3, -0.5, 0.5), spin = 0; if (d.n[0] >= 0) { comp = N[d.n[0]].p.y + k[6]; steer = N[d.n[0]].e.y; spin = d.n[3] >= 0 ? N[d.n[3]].e.x : 0; }
          quat(d.node, mul(Qt{k[0], k[1], k[2], k[3]}, turnAbout({0, 1, 0}, steer))); put(d.n[1], {0, -k[4] + hi(0, comp) / k[5], 0}); euler(d.n[2], 0, spin); } break;
        // its swingarm: swung to the axle's height, the shock between its lug and its top mount. n: as above, what spins, body, shaft, spring; k: length, pivot's height, the arm's, travel, lug, top, body's and spring's lengths
        case D_ARM: { double comp = 0, spin = 0; if (d.n[0] >= 0) { comp = N[d.n[0]].p.y + k[3]; spin = d.n[3] >= 0 ? N[d.n[3]].e.x : 0; }
          const double dy = -k[0] + hi(0, comp) - k[1], dz = sq(hi(1e-6, k[2] * k[2] - dy * dy)); const Qt q = fromTo({0, 0, 1}, unit(V3{0, dy, dz})); quat(d.node, q); euler(d.n[2], 0, spin);
          const V3 b = on(linear(q, N[d.node].p, N[d.node].s), {k[4], k[5], k[6]}), t = {k[7], k[8], k[9]}; const double l = aim(d.n[4], t, b); aim(d.n[5], b, t); aim(d.n[6], t, b); put(d.n[6], t + unit(b - t) * (k[10] * 0.25 + 0.009));
          const V3 z = {1, hi(0.3, (l - k[10] * 0.25 - 0.03 - 0.018) / k[11]), 1}; Nd& s = N[d.n[6]]; if (s.s.y != z.y) { s.s = z; s.own = 1; } } break;
      }
    }
  }
  void place() {
    for (int i = 0; i < nN; i++) {
      Nd& a = N[i]; const Nd* u = a.up >= 0 ? N + a.up : 0; const bool away = a.is & AWAY; if (away) u = 0; a.act = (a.is & 3) == 3 && (!u || u->act); if (a.own && !(a.how & HELD) && a.how != WHOLE) a.L = linear(a.how == TURN_Q ? a.q : turned(a.e, a.how == TURN_E ? 1 : -1), a.p, a.s);
      const bool c = a.own || (u && u->ch); if (c) { a.W = u ? times(u->W, a.L) : a.L; } a.ch = c; a.own = 0;
    }
  }
  bool here(int i) const { for (; i >= 0; i = N[i].up) if ((N[i].is & (ON | AWAY)) != ON) return false; return true; }
  bool pin(int i, V3& o) const { // (in the vehicle's own frame; false: what it's on has come off)
    const Pin& q = P[i]; if (q.how == 2) { V3 a, b; if (!pin(q.a, a) || !pin(q.b, b)) return false; o = a + (b - a) * q.t; return true; }
    if (!here(q.node)) return false; const Nd& n = N[q.node]; if (q.how == 1) { o = q.p + n.p; if (n.up >= 0) o = on(N[n.up].W, o); } else o = on(n.W, q.p); return true;
  }
  void axles() { bool any = false; for (int i = 0; i < nD; i++) { // (n: the pins at its ends; k: up)
    const Drv& d = D[i]; V3 a, b; if (d.kind != D_AXLE || !pin(d.n[0], a) || !pin(d.n[1], b)) continue; V3 x = b - a; const double l = len(x); if (l < 1e-4) continue; x = x * (1 / l); V3 y = {d.k[0], d.k[1], d.k[2]}; y = unit(y - x * dot(y, x)); const V3 z = cross(x, y);
    const V3 m = (a + b) * 0.5; Nd& n = N[d.node]; const M34 L = {{x.x, y.x, z.x, m.x, x.y, y.y, z.y, m.y, x.z, y.z, z.z, m.z}}; if (differ(&L, &n.L, 24)) { n.L = L; n.own = 1; any = true; } }
    if (any) { for (int i = 0; i < nN; i++) if (N[i].ch) moved(i); place(); for (int i = 0; i < nN; i++) if (N[i].is & 4) { N[i].is &= ~4; N[i].ch = 1; } } }
  void moved(int i) { N[i].is |= 4; }
  void links() { for (int i = 0; i < nL; i++) {
    const Lnk& l = L[i]; Nd& n = N[l.node]; V3 a, b; bool ok = pin(l.a, a) && pin(l.b, b); double d = 0; if (ok) { b = b - a; d = len(b); ok = d >= 1e-5; } n.is = ok ? n.is | SEEN : n.is & ~SEEN; n.act = (n.is & 3) == 3; if (!ok) continue;
    const Qt q = fromTo({0, 1, 0}, b * (1 / d)); const V3 s = l.coil ? V3{1, d / l.L0, 1} : V3{l.r, l.len > 0 ? lo(l.len, d * 1.02) : d, l.r}; const M34 m = linear(q, a, s); if (differ(&m, &n.W, 24)) { n.L = n.W = m; n.ch = 1; } } }
  float* at(int slot) const { return T + ((slot % across) * 4 + (slot / across) * texels) * 4; }
  int rows() { int c = 0; if (!T) return 0; for (int i = 0; i < nR; i++) {
    Row& r = R[i]; const Nd& n = N[r.node]; const int v = n.act && (r.on & 1) && !(far && r.on & 2); if (r.slot < 0 || (!n.ch && r.flip >> 1 == v + 1)) continue; float m[16] = {}; if (v) { columns(n.W, m); if (r.flip & 1) for (int k = 0; k < 3; k++) m[k] = -m[k]; }
    r.flip = (r.flip & 1) | (v + 1) << 1; float* t = at(r.slot); if (differ(t, m, 16)) { memcpy(t, m, 64); c++; } } return c; }
};
// N: per node 13 numbers (place, angles, quaternion, size) and 4 (what it's on, how it's turned, whether it's seen and on)
EX(craftNew) Craft* craftNew(int nN, int nD, int nP, int nL, int nR) { const u32 z = sizeof(Craft) + 16 + nN * sizeof(Nd) + nD * sizeof(Drv) + nP * sizeof(Pin) + nL * sizeof(Lnk) + nR * sizeof(Row); Craft* C = (Craft*)halloc(z); memset(C, 0, z); C->nN = nN; C->nD = nD; C->nP = nP; C->nL = nL; C->nR = nR; C->dice = 1;
  C->N = (Nd*)(((uptr)(C + 1) + 15) & ~(uptr)15); C->D = (Drv*)(C->N + nN); C->P = (Pin*)(C->D + nD); C->L = (Lnk*)(C->P + nP); C->R = (Row*)(C->L + nL); return C; }
EX(craftEnd) void craftEnd(Craft* C) { if (C->T) hfree(C->T); if (C->G) { hfree(C->G); hfree(C->Go); } hfree(C); }
// what glows of it (n of them: what, whose, how) -> where what they are at is said, after each craftStep
EX(craftGlows) const double* craftGlows(Craft* C, const i32* g, int n) { C->nG = n; if (!n) return 0; C->G = (Glow*)halloc(n * sizeof(Glow)); C->Go = (double*)halloc(n * 32); memcpy(C->G, g, n * sizeof(Glow)); memset(C->Go, 0, n * 32); return C->Go; }
EX(craftNodes) void craftNodes(Craft* C, const double* d, const i32* n) { for (int i = 0; i < C->nN; i++, d += 13, n += 4) { Nd& a = C->N[i]; memcpy(&a.p, d, 104); a.up = n[0]; a.how = n[1]; a.is = n[2] | n[3] << 1; a.own = 1; a.L = linear(a.q, a.p, a.s); } }
EX(craftDrives) void craftDrives(Craft* C, const double* k, const i32* n) { for (int i = 0; i < C->nD; i++, k += 24, n += 12) { memcpy(&C->D[i], n, 48); memcpy(C->D[i].k, k, 192); } }
EX(craftPins) void craftPins(Craft* C, const double* d, const i32* n) { for (int i = 0; i < C->nP; i++, d += 4, n += 4) { memcpy(&C->P[i], n, 16); memcpy(&C->P[i].p, d, 32); } }
EX(craftLinks) void craftLinks(Craft* C, const double* d, const i32* n) { for (int i = 0; i < C->nL; i++, d += 3, n += 4) { memcpy(&C->L[i], n, 16); memcpy(&C->L[i].r, d, 24); } }
// the rows: node, mirrored, its place in the table (-1: none), drawn from there at all; the table: `across` rows to a line, `texels` a line, floats of it in all
EX(craftRows) float* craftRows(Craft* C, const i32* n, int across, int texels, int floats) { if (C->T) hfree(C->T); C->T = (float*)halloc(floats * 4 + 64); memset(C->T, 0, floats * 4); C->across = across; C->texels = texels; for (int i = 0; i < C->nR; i++) memcpy(&C->R[i], n + i * 4, 16); return C->T; }
// a row drawn or not (its near ones only from near, still)
EX(craftRow) void craftRow(Craft* C, int row, int on) { Row& r = C->R[row]; r.on = (r.on & 2) | (on ? 1 : 0); }
// a node put where the page says (m: 16 numbers, a column at a time; 0: back to its own), on what it's on, or away: broken off, in the vehicle's own space
EX(craftPut) void craftPut(Craft* C, int node, const double* m, int away) { Nd& a = C->N[node]; if (m) { for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) a.L.m[r * 4 + c] = m[c * 4 + r]; a.how |= HELD; } else a.how &= ~HELD; a.is = away ? a.is | AWAY : a.is & ~AWAY; a.own = 1; }
// placed again and its table written, nothing moved on
EX(craftAgain) int craftAgain(Craft* C) { C->place(); C->axles(); C->links(); return C->rows(); }
EX(craftNear) void craftNear(Craft* C, int near) { C->far = !near; }
EX(craftOn) void craftOn(Craft* C, int node, int on) { Nd& a = C->N[node]; const int is = on ? a.is | ON : a.is & ~ON; if (is != a.is) { a.is = is; a.own = 1; } } // (a part off, or back on)
// a frame -> how many rows of the table changed. f, n: the vehicle's block and its counts; g: G_*; kids: the lists drives have
EX(craftStep) int craftStep(Craft* C, const double* f, const i32* n, const double* g, const i32* kids) { C->drive(f, n, g, kids); C->glows(f, n); C->place(); C->axles(); C->links(); return C->rows(); }
EX(craftAt) void* craftAt(Craft* C, int what, int i) { return what == 0 ? (void*)&C->N[i].p : what == 1 ? (void*)C->N[i].W.m : what == 2 ? (void*)&C->N[i].act : what == 3 ? (void*)C->D[i].k : what == 4 ? (void*)&C->N[i].is : (void*)C->T; }
static_assert(sizeof(Nd) == 320 && __builtin_offsetof(Nd, up) == 104 && __builtin_offsetof(Nd, L) == 128, "src/vesselK.js reads a node so");
} }

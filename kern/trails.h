// What trails behind what flies or sails, its numbers and its drawing (gfx/materials/wake_low.mat, trail_low.mat). Both belong to the flight's effects (Fx: fx.h), which drop them; drawn by effects.h.
//   Wake   a boat's: a point dropped behind it now and then, three strips laid over them (the foam from its transom, the two arms of the V), and the spray it throws up: a sheet
//          off each side of the bow, a rooster tail off a motor up on the plane, a fan off the outside of a hard turn, a splash when it slams down, a fire monitor's jet
//   Rush   rocket mode's: faint lines of air going by the camera, so that speed and which way it goes read even against nothing but sky; they fade as the air thins
#pragma once
#include "pen.h"
#include "fx.h"
#include "swell.h"
namespace game {
static const int OVERLAID = 40; // (layers.js ORDER.transparent)
static const Box ANYWHERE = {{0, 0, 0}, {1e5f, 1e4f, 1e5f}};
// a mesh of points and their colours, written again as they change (buffers 0 and 1)
static u32 ribbon(Kit& K, int verts, const u16* ix, int nix, int prim) { static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}}; const u32 m = K.shell(verts, A, 2, 2, nix, 2, ANYWHERE, prim); K.has[MESH].push(m); K.fill(m, Kit::INDEX, 0, ix, (u32)nix * 2); return m; }
struct Wake {
  static const int N = 160; static constexpr double LIFE = 14; // (points kept; s: how long one lasts)
  struct Pt { double x, y, z, sx, sz, age, k, w0, spread; } p[N]; // (sx, sz: which way is right; k: how strong; w0: half as wide as the hull; spread: how fast the V opens)
  i32 first, n, ver; double drop, t, slam, half; V3 stern; // (the newest is p[first]; stern, half: the hull's end and half its beam, as designed)
  Pt& at(int i) { return p[(first + i) % N]; } const Pt& at(int i) const { return p[(first + i) % N]; }
  void make(const Vehicle& A) {
    memset((void*)this, 0, sizeof *this); slam = -9; double z = -INF; for (int i = 0; i < A.nc; i++) { z = hi(z, A.C[i].bz); half = hi(half, ab(A.C[i].bx)); } half = hi(0.3, half);
    stern = {0, INF, z}; for (int i = 0; i < A.nc; i++) { const Col& c = A.C[i]; if (c.hasN && c.bz > z - A.h.oL * 0.12) stern.y = lo(stern.y, c.by); }
  }
  static V3 point(const Head& h, V3 q) { return rot(q - V3{h.comx, h.comy, h.comz}, {h.qx, h.qy, h.qz, h.qw}) + V3{h.xx, h.xy, h.xz}; } // (of the design -> in the world)
  // the frontmost wet column of the bottom on one side; the rearmost over water
  static const Col* bow(const Vehicle& A, int side) { const Col* b = 0; for (int i = 0; i < A.nc; i++) { const Col& c = A.C[i]; if (c.hasN && c.wet > 0.2 && c.bx * side > 0 && (!b || c.bz < b->bz)) b = &c; } return b; }
  static const Col* tail(const Vehicle& A) { const Col* b = 0; for (int i = 0; i < A.nc; i++) { const Col& c = A.C[i]; if (c.wl == c.wl && (!b || c.bz > b->bz)) b = &c; } return b; }
  void step(Fx& F, const Vehicle& A, double dt) {
    const Head& h = A.h; t += dt; if (h.dead) { if (n) { n = 0; ver++; } return; }
    const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 X = rot({1, 0, 0}, q), Z = rot({0, 0, -1}, q), v = {h.vx, h.vy, h.vz}, s = point(h, stern); const double u = h.oSpeed, spd = ab(u);
    const Col* c = tail(A); const double wl = c ? c->wl : 0; const bool wet = c && s.y < wl + 0.25; Puffs& P = F.smoke;
    // ---- the wake: a point every 0.08 s or so while it goes through the water
    drop -= dt; if (wet && spd > 1.2 && drop <= 0) { drop = 0.08; first = (first + N - 1) % N; if (n < N) n++; p[first] = {s.x, wl + 0.05, s.z, X.x, X.z, 0, clampd((spd - 1.2) / 10, 0.15, 1), half * 0.7, 0.2 + spd * 0.04}; }
    if (n && dt != 0) ver++; for (int i = 0; i < n; i++) at(i).age += dt; while (n && at(n - 1).age > LIFE) n--;
    if (!wet && h.oWet < 0.01) return;
    // ---- the spray: a sheet thrown out sideways where the bow wave climbs the hull
    if (spd > 3 && h.oWet > 0.02) for (int side = 1; side >= -1; side -= 2) {
      const Col* b = bow(A, side); if (!b) continue; const V3 o = point(h, {b->bx, b->by, b->bz}); const double m = lo(3, spd * 0.12) * (0.6 + rnd() * 0.8);
      for (int i = 0; i < m; i++) { const double out = spd * (0.12 + rnd() * 0.12), up = 1 + spd * (0.08 + rnd() * 0.08); P.add(o.x + X.x * side * 0.2, b->wl + 0.15, o.z + X.z * side * 0.2, v.x * 0.55 + X.x * side * out, up, v.z * 0.55 + X.z * side * out, 0.7 + rnd() * 0.5, 0.25, 1.4 + spd * 0.05, 0.95, 0.97, 1, 0.55, 0.6, 9.8); }
    }
    // the motors' rooster tails
    for (int k = 0; k < A.ne; k++) {
      const Eng& e = A.En[k]; if (e.type != E_MARINE || !A.P[(int)e.part].alive || e.bite < 0.5 || spd < 7 || !(e.spoolT != 0)) continue; const V3 o = point(h, {e.tax, e.tay, e.taz}); const double g = clampd((spd - 7) / 12, 0, 1) * e.spoolT;
      for (int i = 0; i < 2 * g + rnd(); i++) { const double a = rnd() - 0.5, up = 2 + spd * (0.15 + rnd() * 0.12), b = rnd() - 0.5; P.add(o.x, (c ? wl : o.y) + 0.1, o.z, v.x * 0.35 - Z.x * spd * 0.12 + a, up, v.z * 0.35 - Z.z * spd * 0.12 + b, 0.9 + rnd() * 0.6, 0.4, 2.2 + spd * 0.06, 0.96, 0.98, 1, 0.5 * g + 0.15, 0.5, 9.8); }
    }
    // a hard turn: a fan off the outside of the stern
    const double turn = h.wWy * u; // (+: to the left)
    if (ab(turn) > 3 && spd > 5) { const double side = turn > 0 ? 1 : -1, g = clampd((ab(turn) - 3) / 8, 0, 1); const V3 o = s + X * (side * half); for (int i = 0; i < 3 * g + rnd(); i++) { const double up = 1.5 + spd * 0.2 * rnd(); P.add(o.x, (c ? wl : o.y) + 0.1, o.z, v.x * 0.4 + X.x * side * spd * 0.3, up, v.z * 0.4 + X.z * side * spd * 0.3, 0.9 + rnd() * 0.5, 0.4, 2.5, 0.96, 0.98, 1, 0.55, 0.5, 9.8); } }
    // slamming down off a wave
    if (v.y < -2.5 && h.oWet > 0.05 && t - slam > 0.4) { slam = t; F.splash({h.xx, (c ? wl : h.xy) + 0.1, h.xz}, lo(14, -v.y * 3)); }
  }
  // a fire monitor's jet, from o along d (of the vehicle)
  static void jet(Fx& F, const Vehicle& A, V3 o, V3 d) {
    const Head& h = A.h; const V3 p = point(h, o), w = rot(d, {h.qx, h.qy, h.qz, h.qw});
    for (int i = 0; i < 4; i++) { const double s = 22 + rnd() * 3, a = rnd() - 0.5, b = rnd() - 0.5, c = rnd() - 0.5; F.smoke.add(p.x, p.y, p.z, h.vx + (w.x + a * 0.04) * s, h.vy + (w.y + b * 0.04) * s, h.vz + (w.z + c * 0.04) * s, 2.4 + rnd() * 0.6, 0.25, 2.4, 0.9, 0.95, 1, 0.65, 0.12, 9.8); }
  }
};
struct Rush {
  static const int N = 80; static constexpr double R = 45, OUT = 1e9; // (lines; m: how far round the camera they are; not anywhere yet)
  V3 p[N], dir; double len, k; i32 ver; // (k: how strongly they show)
  void make() { memset((void*)this, 0, sizeof *this); for (V3& q : p) q = {OUT, 0, 0}; }
  bool seen() const { return k > 0.01; }
  // off to the side of the way it goes; ahead of the camera, or anywhere along it
  static V3 begin(V3 cam, V3 dir, bool ahead) { V3 s; s.x = rnd() - 0.5; s.y = rnd() - 0.5; s.z = rnd() - 0.5; s = s + dir * -dot(s, dir); if (dot(s, s) < 1e-4) s = {1, 0, 0}; s = unit(s) * (R * (0.25 + 0.75 * sq(rnd()))); return cam + s + dir * (ahead ? R * (0.3 + 0.7 * rnd()) : R * (rnd() * 2 - 1)); }
  void step(double dt, V3 cam, V3 v, double air, bool on) {
    const double V = game::len(v), want = on ? clampd((V - 50) / 120, 0, 1) * clampd(air, 0, 1) : 0; k += (want * 0.4 - k) * lo(1, dt * 3); if (!seen()) { for (V3& q : p) q = {OUT, 0, 0}; return; }
    dir = v * (1 / hi(V, 1e-3)); len = clampd(V * 0.03, 1.5, 9); ver++; /* (the air stands still: a line's tail trails back along the way it goes) */
    for (V3& q : p) { const V3 r = q - cam; if (dot(r, r) > R * R * 2.2 || dot(r, dir) < -R * 0.6) q = begin(cam, dir, q.x < 1e8); }
  }
};
// ---- how they are drawn
struct WakeDrawn {
  u32 m, d, mi; i32 ver, count; float light[3];
  // l: the smoke's light, on its lit side and its other
  void frame(Kit& K, const Wake& W, bool on, const float* l) {
    const int n = W.n; if (!d) {
      u16 *ix = anew<u16>((Wake::N - 1) * 18), *q = ix; for (int i = 0; i < Wake::N - 1; i++) for (int s = 0; s < 3; s++) { const int a = i * 6 + s * 2; const int c[6] = {a, a + 6, a + 1, a + 1, a + 6, a + 7}; for (const int k : c) *q++ = (u16)k; }
      m = ribbon(K, Wake::N * 6, ix, (Wake::N - 1) * 18, 4); mi = K.mi(mat::wake_low); Kit::tex(mi, par::wake_low::lace, Lace::make(K), MIPS | REPEAT); Kit::How w; w.cull = false; w.count = 3; d = K.draw(m, mi, w); Kit::rank(d, OVERLAID, 4); Kit::offset(mi, -4, -4); light[0] = ver = -1;
    }
    on = on && n > 1; K.show(d, on); if (!on) return; { float q[3]; for (int k = 0; k < 3; k++) q[k] = l[k] * 0.6f + l[k + 3] * 0.4f; if (differ(q, light, 3)) { memcpy(light, q, 12); Kit::put3(mi, par::wake_low::light, q); } } if (ver == W.ver) return; ver = W.ver;
    float *pos = anew<float>(n * 18), *col = anew<float>(n * 24), *o = pos, *c = col;
    for (int i = 0; i < n; i++) {
      const Wake::Pt& p = W.at(i); const double fade = clampd(1 - p.age / Wake::LIFE, 0, 1), k = fade * fade * p.k * clampd(p.age / 0.25, 0, 1), w = p.w0 + p.age * 0.45, arm = p.w0 + p.age * p.spread * 3.2, aw = 0.4 + p.age * 0.24;
      const double S[3][3] = {{-w, w, 0.78 * k}, {arm - aw, arm + aw, 0.6 * k}, {-arm - aw, -arm + aw, 0.6 * k}}; for (int j = 0; j < 3; j++) for (int e = 0; e < 2; e++) { const double* s = S[j]; *o++ = (float)(p.x + p.sx * s[e]); *o++ = (float)p.y; *o++ = (float)(p.z + p.sz * s[e]); *c++ = e ? 1.f : -1.f; *c++ = j ? 1.f : 0.f; *c++ = (float)s[2]; *c++ = 0; }
    }
    K.again(m, 0, pos, (u32)n * 72); K.again(m, 1, col, (u32)n * 96); if (count != n) { count = n; Kit::range(d, 0, (u32)(n - 1) * 18); }
  }
};
struct RushDrawn {
  u32 m, mi, d; i32 ver; float k;
  void frame(Kit& K, const Rush& R, bool on) {
    enum { N = Rush::N }; if (!d) {
      u16* ix = anew<u16>(N * 2); float* c = azero<float>(N * 8); for (int i = 0; i < N * 2; i++) { ix[i] = (u16)i; c[i * 4 + 3] = 1; if (!(i & 1)) c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; } /* (a bright head, a dark tail) */
      m = ribbon(K, N * 2, ix, N * 2, 1); K.fill(m, 1, 0, c, N * 32); mi = K.mi(mat::trail_add_low); Kit::How w; w.cull = false; d = K.draw(m, mi, w); Kit::rank(d, OVERLAID, 10); ver = -1; k = -1;
    }
    on = on && R.seen(); K.show(d, on); if (!on) return; if ((float)R.k != k) Kit::put(mi, par::trail_low::trail, k = (float)R.k, 0, 0, 0); if (ver == R.ver) return; ver = R.ver;
    float *pos = anew<float>(N * 6), *o = pos; for (const V3& p : R.p) { const V3 e = p + R.dir * -R.len; *o++ = (float)p.x; *o++ = (float)p.y; *o++ = (float)p.z; *o++ = (float)e.x; *o++ = (float)e.y; *o++ = (float)e.z; } K.again(m, 0, pos, N * 24);
  }
};
// a boat's wake begun, and a step of it (d, n: the boat's block, flight.h vehicleAt); the jet of one of its fire monitors, from o along d (its own space)
EX(wakeNew) void wakeNew(Fx* F, double* d, const i32* n) { if (!F->wake) F->wake = (Wake*)halloc(sizeof(Wake)); F->wake->make(vehicleAt(d, n)); }
EX(wakeStep) void wakeStep(Fx* F, double* d, const i32* n, double dt) { F->wake->step(*F, vehicleAt(d, n), dt); }
EX(wakeJet) void wakeJet(Fx* F, double* d, const i32* n, double ox, double oy, double oz, double dx, double dy, double dz) { Wake::jet(*F, vehicleAt(d, n), {ox, oy, oz}, {dx, dy, dz}); }
EX(rushNew) void rushNew(Fx* F) { if (!F->rush) F->rush = (Rush*)halloc(sizeof(Rush)); F->rush->make(); }
EX(rushStep) void rushStep(Fx* F, double dt, double cx, double cy, double cz, double vx, double vy, double vz, double air, int on) { F->rush->step(dt, {cx, cy, cz}, {vx, vy, vz}, air, on); }
}

// The hangar and the wind tunnel as they are drawn, written as the renderer's records (pen.h): one room each, a call a frame. The page's side: src/shedK.js; the layers:
// src/gfx/layers/hangar.js, tunnel.js (what they are drawn with, and why: src/gfx/layers/notes/hangar.md).
//   Piece    a mesh of the room's, by its kind: a wall or whatever stands in it, glass, the floor, the sky, the hills, or something plain drawn over it all (the balance markers,
//            the selection's box, the tunnel's arrows). Its row (Line) says how the page has it now; what differs from what was sent is sent
//   light    the page's lamps as the programs take them: a piece's own numbers, and the frame-wide ones (slots) for what else is drawn there: the vehicle, its stand, its crew
//   hangar   from High up the floor's reflection (the room from the camera mirrored in the floor, then the floor once more over itself), the sun's shafts, and dust in them (Ultra)
//   tunnel   the smoke and the shocks (flow.h)
#pragma once
#include "pen.h"
#include "flow.h"
namespace game {
enum { BATCH, GLASS, FLOOR, SKY, HILLS, FLAT, OVER }; // (shedK.js. FLAT: seen through nothing; OVER: through everything)
struct Beam { double at[3], to[3], col[3], k, angle, soft; }; // (a lamp: where, at what, its colour and strength, its cone and how much of that is its soft edge)
struct Overhead { double up[3], sky[3], ground[3], k; };
// a frame, from the page: whether it shows, the exposure, the fog (its colour, from, to; from -1: none), the vehicle's middle; the lamps (key: the hangar's over the vehicle, the tunnel's fill); the sky outside; the floor's light picture and how it's read;
// the shafts' and the dust's colours, its clock, whether each shows; whether the floor reflects, the canvas, the camera; the smoke and what moves (RoomMoves), of the tunnel
struct ShedNow { double on, exposure, fog[5], mid[3]; Beam key, sun; Overhead dome; double zenith[3], horizon[3], disc[3], night, to[3], pic, how, tint[2][3], clock, sees[2], fine, wide, high, cam[16], proj[16], near, far, smoke, movers; };
// what moves in the tunnel (tunnelRun.h): the arrows (twelve numbers each: there, its turn, the shaft's length, the head's place and size, where it stands), how high they stand, the fan's turn, the desk's needles'
struct RoomMoves { double arrow[48], y0, fan, needle[3]; };
struct Line { float see, m[16], col[3], clear, metal, lit, nofog, uv[4], gain; u32 pic, how; }; // (lit: by itself; pic: its picture, 0 none, SOON on its way)
struct ShedLook { double hw, hd, eave, ridge, fill[3], fillNight, floorGain, keyAsSun; };

struct Room : Kit {
  enum { TINT, UVT, KA, KB, ENV, KEYP, KEYD, KEYC, SUND, SUNC, NPAR }; static constexpr u32 SOON = 0xffffffff; static constexpr int MIRRORED = 16, WORLD_ = 1, THROUGH_ = 40, SKY_ = 47, OVER_ = 63, SLOTS = 27; // (bits and orders: layers.js)
  struct Piece { i32 kind, n, told, role; u32 mesh, mi, d, pic, how; float at[16], par[NPAR][4], base[16]; }; // (role: which of the tunnel's movers it is: 1..4 an arrow's shaft, 5..8 its head, 9 the fan, 10..12 a needle; base: where it was put)
  i32 tunnel, cap; ShedLook K; Row<Piece> L; Row<i32> spare; Line* rows; float slot[SLOTS][4]; i32 asks; u32 plain; u8 said[SLOTS]; float P[NPAR][4]; // (P: the light on everything; asks: materials it would draw with that aren't there)
  Line* bank() { if (L.n > cap) { const int c = L.n * 2; Line* q = (Line*)halloc(c * sizeof(Line)); memset((void*)q, 0, c * sizeof(Line)); if (cap) memcpy(q, rows, cap * sizeof(Line)); hfree(rows); rows = q; cap = c; } return rows; }

  // ---- pieces. n: vertices, corners, bytes a corner, which side is seen (three's: 0 its front, 1 its back, 2 both), whether it writes depth, its rank among what's seen through, whether it's lines
  int add(int kind, const i32* n, const float* pos, const float* nor, const float* uv, const float* col, const float* uv1, const void* ix, const Box& box, float slope, float steps, const float* at) {
    if (!plain) { plain = texture(1, 1, RGBA8); u8* w = anew<u8>(4); memset(w, 255, 4); texels(plain, 1, 1, w, 4); }
    const int nv = n[0], side = n[3]; const bool flat = kind >= FLAT; Piece p = {}; p.kind = kind; p.n = nv; memcpy(p.at, at, 64); const Buf B0 = {pos, (u32)nv * 12};
    if (flat) { static const Attr A = {POSITION, 0, F32 | 2, 0, 0, 12}; p.mesh = mesh(nv, &A, 1, &B0, 1, ix, n[1], box, n[2], n[6] ? 1 : 4); p.mi = mi(mat::hangar_flat_low); state(p.mi, 0, false, kind == FLAT); }
    else {
      float* c = anew<float>(nv * 4); for (int i = 0; i < nv; i++) { for (int k = 0; k < 3; k++) c[i * 4 + k] = col ? col[i * 3 + k] : 1; c[i * 4 + 3] = tunnel || outside(pos + i * 3) ? 1 : 0; }
      if (!nor) nor = azero<float>(nv * 3); else if (tunnel && side == 1) { float* q = anew<float>(nv * 3); for (int i = 0; i < nv * 3; i++) q[i] = -nor[i]; nor = q; } // (seen from inside)
      static const Attr A[5] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0 + 1, 3, F32 | 3, 0, 0, 16}, {UV1, 4, F32 | 1, 0, 0, 8}};
      const Buf B[5] = {B0, {nor, (u32)nv * 12}, {uv ? uv : azero<float>(nv * 2), (u32)nv * 8}, {c, (u32)nv * 16}, {uv1, (u32)nv * 8}}; const int nb = kind == FLOOR ? 5 : 4;
      p.mesh = mesh(nv, A, nb, B, nb, ix, n[1], box, n[2]); p.mi = mi(kind == FLOOR ? mat::hangar_low_floor : kind == SKY ? mat::hangar_sky_low : kind == BATCH ? mat::hangar_low : mat::hangar_low_blend); state(p.mi, side == 2 ? 0 : side == 1 ? 2 : 1, n[4] && kind != SKY && kind != HILLS, true, slope, steps); tex(p.mi, par::hangar_low::lmap, plain, LINEAR);
      if (kind == FLOOR) keep(nv, pos, n[1], ix, n[2]);
    }
    How w; w.at = at; w.cull = kind == BATCH || kind == FLOOR; w.order = kind == OVER ? OVER_ : kind == SKY ? SKY_ : kind == BATCH || kind == FLOOR ? order : THROUGH_; if (!tunnel && !flat && kind != FLOOR) w.bits = WORLD_ | MIRRORED;
    p.d = draw(p.mesh, p.mi, w); if (w.order != order && kind != SKY) rank(p.d, w.order, kind == HILLS ? 0 : kind == FLAT ? 3 : n[5] < 30 ? n[5] : 30); // (the hills the first of what's seen through)
    if (spare.n) { const int i = spare.p[--spare.n]; L.p[i] = p; return i; } L.push(p); return L.n - 1;
  }
  void remove(int i) { Piece& p = L.p[i]; drop(DRAW, p.d); drop(MI, p.mi); drop(MESH, p.mesh); p = {}; spare.push(i); }
  void moved(int i, const float* pos) { again(L.p[i].mesh, 0, pos, (u32)L.p[i].n * 12); }
  // where the sun reaches it: indoors the shell shades it
  bool outside(const float* p) const { const double x = p[0], y = p[1], z = p[2]; return ab(x) > K.hw + 0.4 || z < -K.hd - 0.2 || z > K.hd + 0.4 || y > K.eave + (K.ridge - K.eave) * (1 - ab(x) / K.hw) + 0.3; }

  // ---- the light
  static void set(float* o, double a, double b, double c, double d) { o[0] = (float)a; o[1] = (float)b; o[2] = (float)c; o[3] = (float)d; }
  static void set(float* o, const double* c, double k, double d) { set(o, c[0] * k, c[1] * k, c[2] * k, d); }
  static void set(float* o, V3 v, double d) { set(o, v.x, v.y, v.z, d); }
  static V3 along(const Beam& b) { return unit(get(b.to) - get(b.at)); }
  // a spot's light at p, on a surface facing it: by the square of how far, within its cone
  static double spot(const Beam& b, V3 p) { const V3 l = get(b.at) - p; const double d2 = dot(l, l), out = fcos(b.angle), in = fcos(b.angle * (1 - b.soft)), t = clampd((-dot(unit(l), along(b)) - out) / hi(1e-6, in - out), 0, 1); return b.k * t * t * (3 - 2 * t) / hi(d2, 0.01); }
  // the tunnel's look: its room's reflections as a fill and as envLite's horizon, zenith and ground; the fill lamp's share of the vehicle's sky; the glass; what a surface that isn't metal reflects of the room; the sign's gain (drawn as it is, before the tone map)
  static constexpr double T_FILL[3] = {0.9, 0.92, 0.98}, T_ENV[3][3] = {{0.50, 0.52, 0.56}, {0.42, 0.44, 0.48}, {0.16, 0.16, 0.17}}, T_SKY = 0.35, GLASS_ENV = 0.9, GLASS_A = 0.2, SPEC = 0.06, SIGN = 1.35, OFF = 1e4;
  static constexpr double H_ENV[3][3] = {{0.55, 0.56, 0.58}, {0.34, 0.36, 0.40}, {0.30, 0.29, 0.27}}, ENV_K = 0.9; // (the hangar's)
  void light(const ShedNow& f) {
    const double day = lo(1, f.sun.k / 3.6), dim = tunnel ? 1 : 1 - (1 - K.fillNight) * (1 - day), hk = f.dome.k; const V3 kd = along(f.key), sd = tunnel ? along(f.sun) * -1 : unit(get(f.sun.at));
    set(P[KA], f.dome.sky, hk, 0); set(P[KB], f.dome.ground, hk, 0); set(P[ENV], tunnel ? T_FILL : K.fill, dim, tunnel ? 1 : K.floorGain); set(P[SUND], sd, 0); set(P[SUNC], f.sun.col, f.sun.k, 0); set(P[KEYD], kd, 1);
    if (tunnel) { set(P[KEYP], kd * -OFF, 0.99); set(P[KEYC], f.key.col, f.key.k * OFF * OFF, 0); } // (a lamp with no place: a point that far off, its cone open)
    else { set(P[KEYP], f.key.at, 1, fcos(f.key.angle)); set(P[KEYC], f.key.col, f.key.k, 0); }
    float S[SLOTS][4] = {}; const Beam& b = tunnel ? f.sun : f.key; const V3 s = tunnel ? sd : kd * -1; const double (*E)[3] = tunnel ? T_ENV : H_ENV; // (slots: frameGlobals.js SLOT; the hangar's vehicle has the lamp over it for its sun, as strong as at its middle)
    set(S[0], s, f.exposure); set(S[1], b.col, tunnel ? b.k : spot(b, get(f.mid)) * K.keyAsSun, 0); set(S[4], unit(get(f.dome.up)), 0); set(S[6], f.dome.ground, hk, 0); for (int k = 0; k < 3; k++) S[5][k] = (float)(f.dome.sky[k] * hk + (tunnel ? f.key.col[k] * f.key.k * T_SKY : 0));
    if (f.fog[3] < 0) { set(S[10], 0, 0, 0, -1); S[11][0] = 1; } else { set(S[10], f.fog, 1, f.fog[3]); S[11][0] = (float)f.fog[4]; } set(S[12], s, 0); set(S[22], E[0], dim, ENV_K); set(S[23], E[1], dim, 0); set(S[24], E[2], dim, 0);
    for (int i = 0; i < SLOTS; i++) if (i != 3 && (i < 7 || i > 9) && (!said[i] || differ(S[i], slot[i], 4))) { said[i] = 1; memcpy(slot[i], S[i], 16); global(0, i, S[i][0], S[i][1], S[i][2], S[i][3]); }
  }
  // the renderer's tone map (gfx/materials/include/output.glsl), and what it turns into `want`: a colour to be seen as it is
  static void toned(const double* c, double ex, double* o) {
    static const double A[9] = {0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777}, Z[9] = {1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602}; double v[3];
    for (int i = 0; i < 3; i++) { const double x = (A[i] * c[0] + A[i + 3] * c[1] + A[i + 6] * c[2]) * ex / 0.6; v[i] = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081); } for (int i = 0; i < 3; i++) o[i] = clampd(Z[i] * v[0] + Z[i + 3] * v[1] + Z[i + 6] * v[2], 0, 1);
  }
  static void untoned(const float* want, double ex, float* o) { double t[3], x[3], y[3]; for (int i = 0; i < 3; i++) x[i] = t[i] = clampd(want[i], 0, 0.97); for (int k = 0; k < 40; k++) { toned(x, ex, y); for (int i = 0; i < 3; i++) x[i] = hi(0, x[i] + (t[i] - y[i]) * (1 + 2 * x[i])); } for (int i = 0; i < 3; i++) o[i] = (float)x[i]; }
  double exWas; // (the exposure the arrows' colours were last worked out for)
  void dress(Piece& p, const Line& r, const ShedNow& f) {
    float q[NPAR][4]; const int k = p.kind; u32 has = (1u << NPAR) - 1;
    if (k == SKY) { set(q[KA], f.zenith, 1, 0); set(q[KB], f.horizon, 1, 0); set(q[SUNC], f.disc, 1, f.night); set(q[SUND], f.to, 1, 0); has = 1 << KA | 1 << KB | 1 << SUNC | 1 << SUND; }
    else if (k >= FLAT) { memcpy(q[TINT], r.col, 16); has = 1; if (tunnel) { if (p.told && exWas == f.exposure && !differ(p.par[KA], r.col, 4)) return; memcpy(p.par[KA], r.col, 16); untoned(r.col, f.exposure, q[TINT]); } } // (KA: the colour it was worked out from)
    else {
      memcpy(q, P, sizeof q); memcpy(q[TINT], r.col, 16); memcpy(q[UVT], r.uv, 16); q[KA][3] = r.lit; q[KB][3] = r.metal; if (!tunnel) q[KEYD][3] = r.nofog;
      if (tunnel) { const bool glass = k == GLASS; if (glass) { q[KB][3] = (float)GLASS_ENV; q[TINT][3] = (float)GLASS_A; } const double sp = glass || r.lit ? 0 : SPEC * (1 - (double)r.metal), g = r.gain ? SIGN : 1; for (int i = 0; i < 3; i++) q[TINT][i] = (float)(r.col[i] * g + sp); }
    }
    for (int i = 0; i < NPAR; i++) if (has >> i & 1 && (!p.told || differ(q[i], p.par[i], 4))) { if (k < FLAT) memcpy(p.par[i], q[i], 16); else if (!tunnel) memcpy(p.par[i], q[i], 16); put4(p.mi, par::hangar_low::tint + i, q[i]); }
    if (k < FLAT && k != SKY) { const u32 t = r.pic ? r.pic : plain, h = r.pic ? r.how : (u32)LINEAR; if (t != SOON && (t != p.pic || h != p.how)) { p.pic = t; p.how = h; tex(p.mi, par::hangar_low::map, t, h); } } else if (k == SKY && !p.told) tex(p.mi, par::hangar_low::map, plain, LINEAR);
    p.told = 1;
  }

  // ---- what moves in the tunnel: its rows, from how it runs
  void role(int i, int what) { L.p[i].role = what; memcpy(L.p[i].base, L.p[i].at, 64); }
  void stir(const RoomMoves& M) {
    for (int i = 0; i < L.n; i++) {
      Piece& p = L.p[i]; if (!p.role) continue; Line& r = rows[i]; const int w = p.role - 1; if (w >= 8) { // (turned about its own z)
        const double a = w == 8 ? M.fan : M.needle[w - 9], c = fcos(a), s = fsin(a); memcpy(r.m, p.base, 64); for (int k = 0; k < 3; k++) { const double x = p.base[k], y = p.base[4 + k]; r.m[k] = (float)(x * c + y * s); r.m[4 + k] = (float)(y * c - x * s); } continue;
      }
      const double* o = M.arrow + (w & 3) * 12; r.see = o[0] != 0; if (!o[0]) continue; const Qt q = {o[1], o[2], o[3], o[4]}; const bool head = w >= 4; const V3 x = rot({1, 0, 0}, q), y = rot({0, 1, 0}, q), z = rot({0, 0, 1}, q), at = V3{o[8], M.y0, 0} + y * (head ? o[6] : 0); const double k = head ? o[7] : 1, long_ = head ? o[7] : o[5];
      const double v[16] = {x.x * k, x.y * k, x.z * k, 0, y.x * long_, y.y * long_, y.z * long_, 0, z.x * k, z.y * k, z.z * k, 0, at.x, at.y, at.z, 1}; for (int j = 0; j < 16; j++) r.m[j] = (float)v[j];
    }
  }

  // ---- a frame
  void frame(const ShedNow& f) {
    const bool on = f.on != 0; bank(); asks = 0; light(f); if (tunnel && f.movers != 0) stir(*(const RoomMoves*)(uptr)f.movers);
    for (int i = 0; i < L.n; i++) {
      Piece& p = L.p[i]; if (!p.d) continue; const Line& r = rows[i]; dress(p, r, f); if (p.kind == FLOOR) floorPic(p, (u32)f.pic, (u32)f.how); if (differ(p.at, r.m, 16)) { memcpy(p.at, r.m, 64); place(p.d, r.m); } show(p.d, on && r.see != 0);
    }
    exWas = f.exposure; if (tunnel) smoke((Flow*)(uptr)f.smoke, on); else { reflect(f); rays(f, 0); rays(f, 1); } end();
  }

  // ---- the floor: its paint and its light in one picture (src/hangarFloor.js), and from High up what it reflects
  u32 lit, litHow, over, overMi, glass[2], aim, eye; i32 gw, gh, nFloor, cFloor; float* floorPos; u32* floorIx;
  void floorPic(Piece& p, u32 t, u32 how) { if (t && (t != lit || how != litHow)) { lit = t; litHow = how; tex(p.mi, par::hangar_low::lmap, t, how); } }
  void keep(int nv, const float* pos, int ni, const void* ix, int w) { nFloor = nv; cFloor = ni; floorPos = (float*)halloc(nv * 12); memcpy(floorPos, pos, nv * 12); floorIx = (u32*)halloc(ni * 4); for (int i = 0; i < ni; i++) floorIx[i] = w == 4 ? ((const u32*)ix)[i] : ((const u16*)ix)[i]; }
  static constexpr double BASE = 0.07, GRAZE = 0.45, LOD = 1.3, STREAK = 0.004, SCALE = 0.5; // (how much it mirrors: seen straight down, at a grazing angle; how soft; how streaked; its picture's size to the canvas's)
  bool here(int m, int bit) { if (mat[m]) return true; asks |= 1 << bit; return false; }
  void reflect(const ShedNow& f) {
    const bool want = f.on && f.fine && nFloor && f.cam[13] > 0.02 && f.wide > 8 && here(mat::hangar_floor_refl, 0); if (!want) { if (over) show(over, false); return; }
    if (!over) {
      static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{floorPos, (u32)nFloor * 12}, {azero<float>(nFloor * 3), (u32)nFloor * 12}}; const u32 m = mesh(nFloor, A, 2, B, 2, floorIx, cFloor, {{0, 0, 0}, {100, 1, 100}}, 4);
      overMi = mi(mat::hangar_floor_refl); { u32* p = only(overMi, 2 | 4 | 16); p[2] = 1u << 16; const float o[2] = {-1, -1}; memcpy(p + 4, o, 8); } put(overMi, par::hangar_fx::fx, (float)BASE, (float)GRAZE, (float)LOD, (float)STREAK); put3(overMi, par::hangar_fx::tint, 0, 0, 0);
      How w; w.order = THROUGH_; w.cull = false; over = draw(m, overMi, w); rank(over, THROUGH_, 0); // (before the hills, the shafts and what's drawn over it all)
    }
    const int w = (int)hi(64, jround(f.wide * SCALE)), h = (int)hi(64, jround(f.high * SCALE));
    if (w != gw || h != gh) {
      const u32 was[4] = {eye, aim, glass[0], glass[1]}; int lv = levels(w < h ? w : h); if (lv > 5) lv = 5; glass[0] = texture(w, h, RGBA8, lv, ON_TARGET); glass[1] = texture(w, h, DEPTH24, 1, ON_TARGET); aim = target(glass[0], glass[1]); eye = view(aim, MIRRORED, true); gw = w; gh = h;
      u32* p = PEN.t.rec(R_CLEAR, 6); p[0] = eye; p[1] = 1; const float black[4] = {0, 0, 0, 1}; memcpy(p + 2, black, 16); tex(overMi, par::hangar_fx::refl, glass[0], MIPS); static const u8 OF[4] = {VIEW, TARGET, TEX, TEX}; for (int k = 0; k < 4; k++) drop(OF[k], was[k]); // (the one before only now that nothing reads it)
    }
    show(over, true); double c[16], q[16]; memcpy(c, f.cam, 128); memcpy(q, f.proj, 128); static const int UP[5] = {1, 4, 6, 9, 13}; for (const int k : UP) c[k] = -c[k]; q[9] = -q[9]; // (mirrored in the floor, its own up turned back, so faces keep their winding: a floor point lands where the camera sees it, upside down)
    camera(eye, c, q, f.near, f.far); once(eye);
  }

  // ---- the sun's shafts and the dust in them: made again when the sun has moved
  struct Rays { u32 mesh, mi, d; i32 n, fresh; float *pos, *own; float tint[3], fx[2]; } ray[2];
  void sun(int k, int n, const float* pos, const float* own) { Rays& r = ray[k]; hfree(r.pos); hfree(r.own); r.pos = (float*)halloc(n * 12 + 4); r.own = (float*)halloc(n * 12 + 4); memset(r.own, 0, n * 12); memcpy(r.pos, pos, n * 12); for (int i = 0; i < n; i++) r.own[i * 3] = own[i]; r.n = n; r.fresh = 1; }
  static constexpr double SHAFT = 3.5, DUST = 2; // (to the page's colours: those were added in linear light before the tone map, these to what is shown)
  void rays(const ShedNow& f, int k) {
    Rays& r = ray[k]; const int m = k ? mat::hangar_dust : mat::hangar_shaft; if (!(f.on && f.sees[k] && r.n && here(m, 1 + k))) { if (r.d) show(r.d, false); return; }
    if (r.fresh) {
      drop(DRAW, r.d); drop(MESH, r.mesh); static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{r.pos, (u32)r.n * 12}, {r.own, (u32)r.n * 12}}; u32* ix = anew<u32>(r.n); for (int i = 0; i < r.n; i++) ix[i] = (u32)i;
      r.mesh = mesh(r.n, A, 2, B, 2, ix, r.n, {{0, 0, 0}, {200, 200, 200}}, 4, k ? 0 : 4); if (!r.mi) { r.mi = mi(m); { u32* p = only(r.mi, 1 | 2 | 4); p[2] = 1u << 16; } /* (seen from both sides, and not said to be two-sided: its program isn't) */ r.tint[0] = r.fx[0] = -1; } How w; w.order = THROUGH_; w.cull = false; r.d = draw(r.mesh, r.mi, w); rank(r.d, THROUGH_, 5 + k); r.fresh = 0;
    }
    show(r.d, true); float t[3]; for (int i = 0; i < 3; i++) t[i] = (float)(f.tint[k][i] * (k ? DUST : 1)); const float x[2] = {(float)(k ? f.clock : SHAFT), (float)(k ? f.high * 0.8 : 0)}; if (differ(t, r.tint, 3)) { memcpy(r.tint, t, 12); put3(r.mi, par::hangar_fx::tint, t); } if (differ(x, r.fx, 2)) { memcpy(r.fx, x, 8); put(r.mi, par::hangar_fx::fx, x[0], x[1], 0, 0); }
  }

  // ---- the smoke: a ribbon a line, widened by the vertex stage; the shocks: one cone twice
  u32 ribbon, ribbonMi, ribbonD, cone, coneMi, coneD[2]; i32 gen, drawnLines; float u0[4], u1[4], v0[4], coneAt[2][16];
  void shocks(const i32* n, const float* pos, const float* nor, const float* uv, const void* ix, const Box& b) {
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}}; const u32 v = (u32)n[0]; const Buf B[3] = {{pos, v * 12}, {nor, v * 12}, {uv, v * 8}}; cone = mesh(n[0], A, 3, B, 3, ix, n[1], b, n[2]); coneMi = mi(mat::tunnel_cone_low); ribbonMi = mi(mat::tunnel_flow_low); put(coneMi, par::tunnel_low::u1, 0.75f, 0.88f, 1, 0);
    How w; w.order = THROUGH_; w.cull = false; for (u32& d : coneD) { d = draw(cone, coneMi, w); rank(d, THROUGH_, 4); }
  }
  static void give(u32 mi, int pid, float* was, double a, double b, double c, double d) { float v[4]; set(v, a, b, c, d); if (differ(v, was, 4)) { memcpy(was, v, 16); put4(mi, pid, v); } }
  void smoke(Flow* F, bool on) {
    if (!F || !cone) { if (ribbonD) show(ribbonD, false); for (const u32 d : coneD) if (d) show(d, false); return; } const u32 a = (u32)F->P * 2;
    if (gen != F->gen) {
      drop(DRAW, ribbonD); drop(MESH, ribbon); static const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {CUSTOM0 + 1, 2, F32 | 3, 0, 0, 16}, {UV0, 3, F32 | 1, 0, 0, 8}}; const u32 v = (u32)F->N * a; const Buf B[4] = {{F->pos, v * 12}, {F->tan, v * 12}, {F->data, v * 16}, {F->side, v * 8}};
      ribbon = mesh((int)v, A, 4, B, 4, F->ix, F->N * (F->P - 1) * 6, {{0, 5, 0}, {60, 60, 60}}, 4); How w; w.order = THROUGH_; w.cull = false; ribbonD = draw(ribbon, ribbonMi, w); rank(ribbonD, THROUGH_, 3); gen = F->gen; drawnLines = F->N; memset(F->stale, 0, F->N);
    }
    for (int i = 0; i < F->N; i++) { if (!F->stale[i]) continue; int j = i; while (j < F->N && F->stale[j]) F->stale[j++] = 0; const u32 v = (u32)i * a, n = (u32)(j - i) * a; fill(ribbon, 0, v * 12, F->pos + v * 3, n * 12); fill(ribbon, 1, v * 12, F->tan + v * 3, n * 12); fill(ribbon, 2, v * 16, F->data + v * 4, n * 16); i = j; } // (a run of lines traced again)
    if (F->active != drawnLines) { drawnLines = F->active; range(ribbonD, 0, (u32)(F->active * (F->P - 1) * 6)); } show(ribbonD, on); if (on) { give(ribbonMi, par::tunnel_low::u0, u0, F->t, F->flow, F->width, F->mode); give(ribbonMi, par::tunnel_low::u1, u1, F->turb, Flow::SPACING, Flow::OPACITY, 0); }
    const bool fast = on && F->set && F->mach > 1; for (int k = 0; k < 2; k++) { if (fast && differ(coneAt[k], F->cone[k], 16)) { memcpy(coneAt[k], F->cone[k], 64); place(coneD[k], F->cone[k]); } show(coneD[k], fast); } if (fast) give(coneMi, par::tunnel_low::u0, v0, F->t, F->strength, 0, 0);
  }

  void end_() { hfree(L.p); hfree(spare.p); hfree(rows); hfree(floorPos); hfree(floorIx); for (Rays& r : ray) { hfree(r.pos); hfree(r.own); } Kit::free(); }
};
// ---- the page's calls
EX(shedNew) Room* shedNew(int tunnel, const ShedLook* d) { Room* r = (Room*)halloc(sizeof(Room)); memset((void*)r, 0, sizeof(Room)); r->tunnel = tunnel; r->K = *d; return r; }
EX(shedPiece) int shedPiece(Room* r, int kind, const i32* n, const float* pos, const float* nor, const float* uv, const float* col, const float* uv1, const void* ix, const float* box, const float* at) { return r->add(kind, n, pos, nor, uv, col, uv1, ix, *(const Box*)box, box[6], box[7], at); }
EX(shedGone) void shedGone(Room* r, int i) { r->remove(i); }
EX(shedMoved) void shedMoved(Room* r, int i, const float* pos) { r->moved(i, pos); }
EX(shedSun) void shedSun(Room* r, int k, int n, const float* pos, const float* own) { r->sun(k, n, pos, own); }
EX(shedShocks) void shedShocks(Room* r, const i32* n, const float* pos, const float* nor, const float* uv, const void* ix, const float* box) { r->shocks(n, pos, nor, uv, ix, *(const Box*)box); }
EX(shedRole) void shedRole(Room* r, int i, int what) { r->role(i, what); }
EX(shedRows) Line* shedRows(Room* r) { return r->bank(); }
EX(shedFrame) int shedFrame(Room* r, const ShedNow* f) { r->frame(*f); return r->asks; }
EX(shedFree) void shedFree(Room* r) { r->end_(); hfree(r); }
}

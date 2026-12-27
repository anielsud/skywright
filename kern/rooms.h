// The hangar's and the wind tunnel's rooms set up here (shed.h draws them): their shapes, stored (assets/models/rooms.bin.gz: tools/models/rooms.mjs) or a few of three's (geom.h), what each
// wears (HANGAR_, TUNNEL_), and a frame: the hangar's light by the hour (hangar.h Daylight), its balance marks and the box round the chosen part from its session, its walls' pictures as
// they come; the tunnel's lamps, always these, its smoke and what moves in it. What a host still hands over: the picture of the hangar's floor (roomPaint: src/hangarFloor.js, tools/native/app/hall.cpp),
// and the triangles of a part being put on (roomGhost), which its works made.
#pragma once
#include "roam.h"
#include "plait.h"
#include "hangar.h"
#include "tunnelRun.h"
#include "props.h"
namespace game {
using bench::Daylight;
// what a room is of besides its pieces. hour: the one its light is of; glaze, hills, signs: the pieces that change with it; marks: the first of the balance marks' (com, its ring, col, the arrow's line and head), then the box; ghost: the piece that's being put on, 1 more
struct Chamber : Room { Stage* S; double hour; Daylight day; i32 ghost, glaze, hills, signs, marks; u32 paint, paintWas; i32 pw, ph; struct Wall { i32 piece, small, big; }; Wall walls[12]; i32 nWall; const bench::Hangar::Out* at; };
namespace rooms {
using namespace bench;
struct Head { u32 magic; i32 bytes, nArr, arrs, nForm, forms, nFoot, feet, nLamp, lamps; };
struct Arr { i32 at, n, kind; }; // (kind 0: floats, 1: corners; plait.h)
struct Form { i32 set, mat, list[4], ix, nv, ni; }; // (list: where they are, their ways, in the picture, colours: from 1, 0 none)
enum { SET_HANGAR, SET_HALL, SET_FAN, SET_DIAL, SET_NEEDLE };
static const u32 MAGIC = 0x4d4f4f52; static const u8* FILE = 0; // (the session's)
static bool opened(const u8* f, u32 n) { if (n < sizeof(Head) || ((const Head*)f)->magic != MAGIC || (u32)((const Head*)f)->bytes != n) return false; AtHome h; u8* q = (u8*)halloc(n); memcpy(q, f, n); hfree((void*)FILE); FILE = q; return true; }
template <class T> static const T* in(i32 at) { return (const T*)(FILE + at); }
static const Head& head() { return *in<Head>(0); }
template <class T> static const T* list(int k) { if (!k) return 0; const Arr& a = in<Arr>(head().arrs)[k - 1]; T* o = anew<T>(a.n + 4); plaitOut(FILE + a.at, a.n, (int)sizeof(T), a.kind, (u8*)o); return o; }

// ---- what they wear. how: seen from inside (IN_), from both sides (TWO), lit by itself (LIT_), its texels a hand nearer than what they lie on (NEAR_TO)
enum { IN_ = 1, TWO = 2, LIT_ = 4, NEAR_TO = 8 }; struct Wear { double metal; i32 how; }; struct Tint { u32 rgb; double metal; i32 how; float glow[3]; };
static const Wear HANGAR_[16] = {{0.25, 0}, {0.95, 0}, {0.2, TWO}, {0, 0}, {0.2, 0}, {0.85, 0}, {0, 0}, {0, 0}, {0, TWO}, {0, 0}, {0, LIT_}, {0, LIT_}, {0, LIT_ | TWO}, {0, 0}, {0, 0}, {0, NEAR_TO}}; // (paint metal clad block door plate wood rubber tarp sign lit glow sky ground apron marks: rooms.mjs HANGAR)
enum { CLAD = 2, BLOCK, DOOR_, PLATE, WOOD, RUBBER, SIGN = 9, LIT, GLAZE = 12, APRON = 14 };
static const Tint TUNNEL_[16] = {{0x34373c, 0, 0}, {0x15181c, 0, 0}, {0x262b31, 0, IN_}, {0x7d848c, 0.85, 0}, {0x3e454d, 0.7, 0}, {0xe0a400, 0.2, 0}, {0xd8dde2, 0, 0}, {0x4b525a, 0.6, 0}, {0x2c3136, 0.5, 0}, {0x2a2f36, 0.2, 0},
  {0, 0, LIT_, {2.6f, 2.6f, 2.4f}}, {0, 0, LIT_, {0.08f, 0.35f, 0.55f}}, {0, 0, LIT_, {0.3f, 2.2f, 0.6f}}, {0, 0, LIT_, {2.4f, 0.25f, 0.15f}}, {0xf2efe6, 0, 0}, {0xff3020, 0, LIT_}}; // (floor dark wall steel frame yellow stripe duct blade desk lamp screen led red dial needle)
static void tinted(u32 c, float* o) { for (int k = 0; k < 3; k++) o[k] = (float)geom::linear(c >> (16 - k * 8)); }

// ---- a piece
struct Laid { int kind = BATCH, side = 0; bool depth = true, lines = false; int rank = 0; float slope = 0, steps = 0; };
static Line& rowOf(Chamber& R, int i, const geom::Mat4& at, const float* col, double clear = 1) { Line& r = R.bank()[i]; memset((void*)&r, 0, sizeof r); r.see = 1; for (int e = 0; e < 16; e++) r.m[e] = (float)at.e[e]; memcpy(r.col, col, 12); r.clear = (float)clear; r.uv[0] = r.uv[1] = 1; return r; }
static const float WHITE_[3] = {1, 1, 1};
static int put(Chamber& R, const Laid& how, int nv, const float* pos, const float* nor, const float* uv, const float* col, const float* uv1, const void* ix, int ni, int wide, const geom::Mat4& at) {
  Box B; { double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < nv * 3; i++) { const int e = i % 3; b[e] = lo(b[e], pos[i]); b[e + 3] = hi(b[e + 3], pos[i]); } for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2 + 1e-3); } }
  const i32 n[7] = {nv, ni, wide, how.side, how.depth, how.rank, how.lines}; float m[16]; for (int e = 0; e < 16; e++) m[e] = (float)at.e[e]; return R.add(how.kind, n, pos, nor, uv, col, uv1, ix, B, how.slope, how.steps, m);
}
static int put(Chamber& R, const Laid& how, const geom::Shape& B, const geom::Mat4& at, const float* uv1 = 0) { int wide; const void* ix = B.corners(wide); return put(R, how, B.at(), B.P.p, B.N.p, B.U.p, 0, uv1, ix, B.I.n, wide, at); }
static int put(Chamber& R, const Laid& how, const Form& f, const geom::Mat4& at) { return put(R, how, f.nv, list<float>(f.list[0]), list<float>(f.list[1]), list<float>(f.list[2]), list<float>(f.list[3]), 0, list<u16>(f.ix), f.ni, 2, at); }
static int side(int how) { return how & TWO ? 2 : how & IN_ ? 1 : 0; }
static geom::Mat4 at(double x, double y, double z) { return geom::shift(x, y, z); }
template <class F> static void each(int set, F f) { const Form* L = in<Form>(head().forms); for (int k = 0; k < head().nForm; k++) if (L[k].set == set) f(L[k]); }

// ---- the wind tunnel (src/tunnelScene.js: how high, how long): air blows along +z, from the contraction to the fan; the vehicle's centre of mass sits at (0, Y0, 0)
static constexpr double TY0 = 5, FAN_Y = 6.6, FAN_Z = 26, SIDE_X = 8; enum { SHAFT_ = 1, HEAD_ = 5, FAN_ = 9, NEEDLE_ = 10 }; // (shed.h Piece::role)
static void stored(Chamber& R, int set, const geom::Mat4& at, int role) {
  each(set, [&](const Form& f) { const Tint& t = TUNNEL_[f.mat]; float c[3]; if (t.how & LIT_ && !t.rgb) memcpy(c, t.glow, 12); else tinted(t.rgb, c); Laid h; h.side = side(t.how); const int i = put(R, h, f, at); Line& r = rowOf(R, i, at, c); if (t.how & LIT_) r.lit = 1; else r.metal = (float)t.metal; if (role) R.role(i, role); });
}
static void plain(Chamber& R, const geom::Shape& B, u32 rgb, double metal, const geom::Mat4& at) { float c[3]; tinted(rgb, c); rowOf(R, put(R, Laid(), B, at), at, c).metal = (float)metal; }
// the smoke's rake, all in one shape, each triangle's corners its own: a nozzle a streamline, on feed pipes from a manifold on the floor (tunnelRun.h)
static geom::Shape rake(const double* P, int n) {
  geom::Shape o; for (int i = 0; i < n; i++) {
    const double* p = P + i * 5; const int what = (int)p[0]; const double len = p[4]; geom::Shape B; if (what == 3) B.box(len, 0.18, 0.3); else if (what == 1) B.cylinder(0.045, 0.045, len, 8); else if (what == 2) B.cylinder(0.03, 0.03, len, 6); else B.cylinder(0.035, 0.05, len, 8);
    if (what == 0 || what == 2) B.moved(0, geom::turned(0, PI / 2)); B.moved(0, at(p[1], p[2], p[3])); for (int k = 0; k < B.I.n; k++) { const u32 v = B.I.p[k]; memcpy(o.P.add(3), B.P.p + v * 3, 12); memcpy(o.N.add(3), B.N.p + v * 3, 12); float* u = o.U.add(2); u[0] = u[1] = 0; o.I.push((u32)o.I.n); }
  } return o;
}
static void tunnel(Chamber& R, const Flow* F) {
  const double* P = tunRakeOf(*F); const int nRake = (int)P[0]; double* pipes = (double*)halloc(nRake * 40 + 8); memcpy(pipes, P + 1, nRake * 40); areset(); R.tunnel = 1; const geom::Mat4 mid = at(0, TY0, 0);
  stored(R, SET_HALL, at(0, 0, 0), 0);
  { Laid h; h.kind = GLASS; h.side = 2; h.depth = false; h.rank = 6; float c[3]; tinted(0xd8ecff, c); for (int k = 0; k < 3; k++) { geom::Shape B; if (k < 2) B.plane(28, 10); else B.plane(16, 28); const geom::Mat4 M = k < 2 ? geom::times(at(k ? SIDE_X : -SIDE_X, 5, 0), geom::turned(1, PI / 2)) : geom::times(at(0, 10, 0), geom::turned(0, PI / 2)); rowOf(R, put(R, h, B, M), M, c, 0.1); } }
  stored(R, SET_FAN, at(0, FAN_Y, FAN_Z + 1.2), FAN_);
  for (int k = 0; k < 3; k++) { const geom::Mat4 M = geom::times(geom::times(at(-12.78, 2.05, 0.8 + k * 2.2), geom::turned(1, -PI / 2)), geom::turned(0, -0.45)); stored(R, SET_DIAL, M, 0); stored(R, SET_NEEDLE, M, NEEDLE_ + k); } // (three dials on the desk: lift, drag, speed)
  { geom::Shape B; B.plane(9, 2.25); const geom::Mat4 M = geom::times(at(-14.5, 13.5, 0), geom::turned(1, PI / 2)); Line& r = rowOf(R, put(R, Laid(), B, M), M, WHITE_); r.lit = r.gain = 1; r.pic = R.S->pic(pic::tunnel_sign); r.how = R.S->read(pic::tunnel_sign); }
  { geom::Shape B; B.sphere(0.22, 20, 12); plain(R, B, 0xcfd5db, 1, at(0, TY0 - 0.18, 0)); } // (the ball the model hangs on)
  plain(R, rake(pipes, nRake), 0x9aa3ac, 0.9, at(0, 0, 0)); hfree(pipes);
  // the arrows at the middle of the mass: lift, drag, side push, weight
  geom::Shape S, H; S.cylinder(0.055, 0.055, 1, 10); S.moved(0, at(0, 0.5, 0)); H.cylinder(0, 0.16, 0.34, 14); H.moved(0, at(0, 0.17, 0)); Laid h; h.kind = OVER; h.depth = false; h.rank = 30; static const u32 COL[4] = {0x4cd486, 0xff5a4f, 0xc58cff, 0xffd400};
  for (int k = 0; k < 4; k++) { float c[3]; tinted(COL[k], c); for (int e = 0; e < 2; e++) { const int i = put(R, h, e ? H : S, mid); rowOf(R, i, mid, c, 0.92); R.role(i, (e ? HEAD_ : SHAFT_) + k); } }
  // a shock: an open cone, its point at the origin, opening along +z to 1 at z = 1; v from 0 there to 1
  { geom::Shape B; B.cylinder(0, 1, 1, 64, 8, true); B.moved(0, at(0, -0.5, 0)); B.moved(0, geom::turned(0, -PI / 2)); for (int i = 1; i < B.U.n; i += 2) B.U.p[i] = (float)(1 - B.U.p[i]); int wide; const void* ix = B.corners(wide); const i32 n[3] = {B.at(), B.I.n, wide}; R.shocks(n, B.P.p, B.N.p, B.U.p, ix, B.box()); }
}
static void lamp(Beam& b, V3 at, V3 to, V3 col, double k, double angle = 0, double soft = 0) { memcpy(b.at, &at, 24); memcpy(b.to, &to, 24); memcpy(b.col, &col, 24); b.k = k; b.angle = angle; b.soft = soft; }
static void dome(Overhead& d, V3 sky, V3 ground, double k) { d.up[0] = d.up[2] = 0; d.up[1] = 1; memcpy(d.sky, &sky, 24); memcpy(d.ground, &ground, 24); d.k = k; }
// v: the exposure, the smoke, what moves (tunnelRun.h)
static void tunnelNow(Chamber& R, bool on, const double* v) {
  ShedNow f = {}; f.on = on; f.exposure = v[0]; f.fog[3] = -1; f.fog[4] = 1; f.smoke = v[1]; f.movers = v[2];
  dome(f.dome, paintOf(0xc4d8ff), paintOf(0x23262b), 0.9); lamp(f.sun, {-9, 22, -10}, {0, TY0, 0}, paintOf(0xfff4e6), 2.3); lamp(f.key, {12, 8, 14}, {0, 0, 0}, paintOf(0x9fc4ff), 0.7); R.frame(f);
}

// ---- the hangar (src/hangarEnv.js)
static bool fine(const Stage& S) { return (int)S.in.tier >= quality::HIGH; }
// the pictures the building wears, small and big (High, Ultra: the small ones till the big are in), each its relief laid in (tools/hangar/relief.py); the floor's tile, whose mean is divided out: the picture over it has its colour
struct Pair { i32 mat, small, big; }; enum { TILE = 100 };
static const Pair WALLS_[] = {{TILE, pic::hangar_floor_1024, pic::hangar_floor_2048}, {CLAD, pic::hangar_cladding_512, pic::hangar_cladding_1024}, {DOOR_, pic::hangar_door_512, pic::hangar_door_1024}, {PLATE, pic::hangar_plate_256, pic::hangar_plate_512}, {WOOD, pic::hangar_plywood_256, pic::hangar_plywood_512},
  {BLOCK, pic::hangar_block_512, pic::hangar_block_1024}, {APRON, pic::hangar_apron_512, pic::hangar_apron_1024}, {RUBBER, pic::hangar_rubber_256, pic::hangar_rubber_512}};
static const double MEAN[2][3] = {{0.34128675, 0.29337376, 0.25237429}, {0.34100955, 0.29361058, 0.25239863}}; // (floor_1024, floor_2048, linear: tools/hangar/relief.py says them)
static const geom::Mat4 HERE = {{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}};
// at: its session (0: none), look: src/hangarFloor.js HANGAR_LOOK
static void hangar(Chamber& R, const Hangar::Out* H, const double* look) {
  R.at = H; R.hour = -1; R.K = {HALL_W, HALL_D, EAVES, TOP_, {look[0], look[1], look[2]}, look[3], look[4], look[5]}; const auto walled = [&](int mat, int piece) { for (const Pair& p : WALLS_) if (p.mat == mat) R.walls[R.nWall++] = {piece, p.small, p.big}; };
  // the hills all around, a painted band; the sky, after all that is solid, tested by depth: it is worked out only where it shows (the door, the skylights)
  { geom::Shape B; B.cylinder(1500, 1500, 200, 64, 1, true); const geom::Mat4 M = at(0, 66, 0); Laid h; h.kind = HILLS; h.side = 1; h.depth = false; h.rank = -1; Line& r = rowOf(R, R.hills = put(R, h, B, M), M, WHITE_); r.lit = r.nofog = 1; r.pic = R.S->pic(pic::hangar_hills); r.how = R.S->read(pic::hangar_hills); }
  { geom::Shape B; B.sphere(1900, 32, 16); Laid h; h.kind = SKY; h.side = 1; h.depth = false; h.rank = 5; rowOf(R, put(R, h, B, HERE), HERE, WHITE_); }
  { geom::Shape B; B.plane(HALL_W * 2, HALL_D * 2); B.moved(0, geom::turned(0, -PI / 2)); const int n = B.at(); float* u = anew<float>(n * 2); for (int i = 0; i < n; i++) { const double x = B.P.p[i * 3], z = B.P.p[i * 3 + 2]; B.U.p[i * 2] = (float)(x / 4); B.U.p[i * 2 + 1] = (float)(z / 4); u[i * 2] = (float)((x + HALL_W) / (HALL_W * 2)); u[i * 2 + 1] = (float)((z + HALL_D) / (HALL_D * 2)); }
    Laid h; h.kind = FLOOR; const int i = put(R, h, B, HERE, u); rowOf(R, i, HERE, WHITE_); walled(TILE, i); }
  each(SET_HANGAR, [&](const Form& f) {
    const Wear& w = HANGAR_[f.mat]; Laid h; h.side = side(w.how); if (w.how & NEAR_TO) h.slope = h.steps = -2; const int i = put(R, h, f, HERE); Line& r = rowOf(R, i, HERE, WHITE_); if (w.how & LIT_) r.lit = 1; else r.metal = (float)w.metal; walled(f.mat, i);
    if (f.mat == SIGN || f.mat == LIT) { r.pic = R.S->pic(pic::hangar_signs); r.how = R.S->read(pic::hangar_signs); } if (f.mat == LIT) R.signs = i; if (f.mat == GLAZE) R.glaze = i; });
  // the balance marks: the centre of mass (a ring round it), the centre of lift, the thrust's arrow (a line, its head); the box round the chosen part. Seen through everything, but for the box
  if (!H) return; const auto mark = [&](const geom::Shape& B, u32 c, double clear, int rank, bool lines, int kind) { Laid h; h.kind = kind; h.lines = lines; h.rank = rank; float col[3]; tinted(c, col); const int i = put(R, h, B, HERE); rowOf(R, i, HERE, col, clear).see = 0; return i; };
  const auto ends = [](geom::Shape& B, int n, const double* p) { for (int i = 0; i < n; i++) B.corner(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], 0, 0, 0, 0, 0); };
  { geom::Shape B; B.sphere(0.28, 20, 14); R.marks = mark(B, 0xffd400, 0.95, 10, false, OVER); geom::Shape O; O.torus(0.42, 0.05, 8, 24); mark(O, 0x111111, 1, 11, false, OVER); mark(B, 0x3ab0ff, 0.95, 10, false, OVER); }
  { geom::Shape L; static const double P[6] = {0, 0, 0, 0, 1, 0}; ends(L, 2, P); L.I.push(0); L.I.push(1); mark(L, 0xff5a36, 1, 10, true, OVER); geom::Shape C; C.cylinder(0, 0.5, 1, 5); C.moved(0, at(0, -0.5, 0)); mark(C, 0xff5a36, 1, 10, false, OVER); }
  { geom::Shape B; double P[24]; for (int i = 0; i < 24; i++) P[i] = (i / 3) >> (i % 3) & 1 ? 0.5 : -0.5; ends(B, 8, P); static const u8 E[24] = {0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7}; for (const u8 e : E) B.I.push(e); mark(B, 0xffd400, 1, 0, true, FLAT); }
}
static void coloured(Line& r, V3 c) { r.col[0] = (float)c.x; r.col[1] = (float)c.y; r.col[2] = (float)c.z; }
static void placed(Line& r, V3 at, Qt q, V3 s) { const V3 x = rot({1, 0, 0}, q) * s.x, y = rot({0, 1, 0}, q) * s.y, z = rot({0, 0, 1}, q) * s.z; const double m[16] = {x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, at.x, at.y, at.z, 1}; for (int e = 0; e < 16; e++) r.m[e] = (float)m[e]; }
static void marked(Chamber& R) {
  const Hangar::Out& o = *R.at; Line* r = R.bank() + R.marks; const bool on = o.dots != 0, push = on && o.pushes; static const Qt NONE_ = {0, 0, 0, 1}; const V3 one = {1, 1, 1};
  r[0].see = r[1].see = on; r[2].see = on && o.lifts; r[3].see = r[4].see = push; r[5].see = o.box != 0; if (on) { placed(r[0], o.com, NONE_, one); placed(r[1], o.com, NONE_, one); placed(r[2], o.col, NONE_, one); }
  if (push) { placed(r[3], o.com, o.push, {1, hi(0.0001, o.length - 0.6), 1}); placed(r[4], o.com + rot({0, o.length, 0}, o.push), o.push, {0.35, 0.6, 0.35}); } if (o.box) placed(r[5], o.bMid, NONE_, o.bSize);
  if (R.ghost) { Line& g = R.bank()[R.ghost - 1]; g.see = o.ghost != 0; if (o.ghost) { placed(g, o.gAt, o.gQ, {o.flip, 1, 1}); g.clear = (float)o.clear; } }
}
// what's being put on, see-through where the pointer has it: a part's n triangles (nine numbers each, in its own space); none: no part. (After penBegin)
static void ghost(Chamber& R, const float* p, int n) {
  if (R.ghost) R.remove(R.ghost - 1); R.ghost = 0; if (n <= 0) return; u32* ix = anew<u32>(n * 3); for (int i = 0; i < n * 3; i++) ix[i] = i; Laid h; h.kind = FLAT; h.depth = false; float col[3]; tinted(0x4fc3ff, col); const int i = put(R, h, n * 3, p, 0, 0, 0, 0, ix, n * 3, 4, HERE); rowOf(R, i, HERE, col, 0.45).see = 0; R.ghost = i + 1;
}
static void keyLamp(Beam& b, const Daylight& L) { lamp(b, {3, EAVES - 1.5, 5}, {0, 0, 0}, paintOf(0xfff4e6), L.keyK, 0.95, 1); }
// v: the exposure, the hour, the dust's clock, the vehicle's middle (3), the canvas (2), the camera's near and far, where it is (16); o: how many of its pictures are still to come
static void hangarNow(Chamber& R, bool on, const double* v, const double* P, double* o) {
  Daylight& L = R.day; Line* rows = R.bank(); const Stage& S = *R.S; const bool big = fine(S);
  if (v[1] != R.hour) { R.hour = v[1]; L = *hgHour(v[1]); R.sun(0, (int)L.nBeam, L.beam, L.fade); R.sun(1, (int)L.nMote, L.mote, L.seed); coloured(rows[R.hills], L.hills); coloured(rows[R.glaze], L.glaze); coloured(rows[R.signs], V3{1, 1, 1} * L.lit); }
  int left = 0; for (int k = 0; k < R.nWall; k++) { const Chamber::Wall& w = R.walls[k]; const auto lost = [&](int p) { return S.k[PICTURES + p].state == Stage::LOST; }; int p = big ? w.big : w.small; if (!S.has(p) && !lost(p)) left++; if (!S.has(p)) p = w.small; Line& r = rows[w.piece]; const bool in = S.has(p); r.see = in || lost(p); r.pic = in ? S.pic(p) : 0; r.how = in ? S.read(p) : 0; if (!k && in) for (int e = 0; e < 3; e++) r.col[e] = (float)(1 / MEAN[p == w.big][e]); }
  o[0] = left; if (R.at) marked(R); ShedNow f = {}; const bool up = L.up != 0; const V3 to = L.to; f.on = on; f.exposure = v[0]; memcpy(f.fog, &L.fog, 24); f.fog[3] = 300; f.fog[4] = 1700; memcpy(f.mid, v + 3, 24);
  keyLamp(f.key, L); lamp(f.sun, to * 160, {0, 0, 0}, L.sun, up ? L.sunK : 0); dome(f.dome, L.dome, L.ground, L.domeK); memcpy(f.zenith, &L.zenith, 24); memcpy(f.horizon, &L.horizon, 24); memcpy(f.disc, &L.disc, 24); f.night = L.night; memcpy(f.to, &to, 24);
  f.pic = R.paint; f.how = R.paint ? (u32)(MIPS | aniso(S.sharp())) : 0; memcpy(f.tint[0], &L.shaft, 24); memcpy(f.tint[1], &L.dust, 24); f.clock = v[2]; f.sees[0] = big && up && to.y > 0.05; f.sees[1] = f.sees[0] && (int)S.in.tier == quality::ULTRA; f.fine = big; f.wide = v[6]; f.high = v[7]; f.near = v[8]; f.far = v[9]; memcpy(f.cam, v + 10, 128); memcpy(f.proj, P, 128);
  R.frame(f); if (R.paintWas) { R.drop(TEX, R.paintWas); R.paintWas = 0; } // (the floor's picture before, once nothing reads it)
}
// where the floor's picture goes, w x h (after penBegin)
static u32 paint(Chamber& R, int w, int h) { if (!R.paint || R.pw != w || R.ph != h) { if (R.paint) R.paintWas = R.paint; R.paint = R.texture(w, h, SRGBA8, Kit::levels(w > h ? w : h), 2); R.pw = w; R.ph = h; } return R.paint; }
}
}
// the file, unpacked -> whether it is one
EX(roomsNew) int roomsNew(const u8* file, u32 n) { return game::rooms::opened(file, n); }
EX(roomPaint) u32 roomPaint(game::Chamber* R, int w, int h) { return game::rooms::paint(*R, w, h); }
EX(roomGhost) void roomGhost(game::Chamber* R, const float* p, int n) { game::rooms::ghost(*R, p, n); }
// the hangar's key lamp's fall-off over the vehicle, for show.h showKey (12): its paint takes the key as a sun, as bright all over as at its middle (mid), but a lamp gives a big vehicle's outer parts much less: laid into its paint. rest: the light there is
// besides, against the key's (src/hangarFloor.js HANGAR_LOOK keyAsSun, keyRest)
EX(roomKey) const double* roomKey(double hour, const double* mid, double asSun, double rest) { using namespace game; using namespace game::rooms; const Daylight L = *hgHour(hour); Beam b; keyLamp(b, L); const game::V3 m = get(mid), d = Room::along(b); double* o = anew<double>(12); memcpy(o, b.at, 24); memcpy(o + 3, &d, 24); o[6] = fcos(b.angle); o[7] = fcos(b.angle * (1 - b.soft)); o[8] = b.k; o[9] = asSun; o[10] = rest; o[11] = Room::spot(b, m) * asSun + rest; return o; }
// where things darken its floor (six numbers each: src/hangarEnv.js), and where its lamps hang (two): how many of each, then where they are
EX(roomsSay) const int* roomsSay() { using namespace game::rooms; int* o = anew<int>(4); if (!FILE) return o[0] = o[2] = 0, o; const Head& H = head(); o[0] = H.nFoot; o[1] = (int)(uptr)(FILE + H.feet); o[2] = H.nLamp; o[3] = (int)(uptr)(FILE + H.lamps); return o; }
// what darkens the hangar's floor (six numbers each), or where its lamps hang (two): where they lie, and how many
EX(roomsList) const void* roomsList(int lamps, i32* n) { using namespace game::rooms; if (!FILE) return *n = 0, FILE; const Head& H = head(); *n = lamps ? H.nLamp : H.nFoot; return FILE + (lamps ? H.lamps : H.feet); }

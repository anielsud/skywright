// The small sites a place has built into it, made here of the lists placeBuilt.h puts together: the launch complex (where it goes,
// what stands round it, its slab and trench: src/launchpad.js), New York's rooftop helipads (where each stands on its roof, its merged meshes: src/helipad.js),
// the stunt park's pad (src/stuntPark.js), the marina (its ramps, boathouse, buoys and where its boats lie: src/marina.js), and every stored model's
// collision triangles stood in its place (src/collide.js CollisionMesh's numbers). Walls and roofs are written as village.h's Mesh writes them (buildings.js Builder).
#pragma once
#include "village.h"
#include "missions.h"
#include "noise.h"
#include "placeModels.h"
namespace game {
namespace sites {
using vil::Mesh; using vil::P3; using vil::ti;
struct Stored { const float* pos; const i8* nor; const float* uv; const u8 *col, *atl; const u32* idx; i32 n, ni; }; // (a stored shape, tools/models: the page's table of 8 numbers a shape)
enum { CELL_PLAIN = 0, CELL_METAL = 16, CELL_CONC = 25 }; // (facades.js C)

// ---- what a Builder does that village.h's Mesh has no need of
static void append(Mesh& M, const Stored& s) {
  M.room(s.n, s.ni); const u32 o = M.n; const bool turned = M.sn != 0 || M.cs != 1;
  memcpy(M.nor + o * 3, s.nor, s.n * 3); memcpy(M.uv + o * 2, s.uv, s.n * 8); memcpy(M.col + o * 3, s.col, s.n * 3); memcpy(M.atl + o * 4, s.atl, s.n * 4);
  for (int i = 0; i < s.n * 3; i += 3) {
    float* P = M.pos + o * 3 + i; const double x = s.pos[i], z = s.pos[i + 2]; P[0] = M.fx + x * M.cs + z * M.sn; P[1] = M.fy + (double)s.pos[i + 1]; P[2] = M.fz - x * M.sn + z * M.cs;
    if (turned) { const double a = s.nor[i], c = s.nor[i + 2]; i8* n = M.nor + o * 3 + i; n[0] = ti(jround(a * M.cs + c * M.sn)); n[2] = ti(jround(-a * M.sn + c * M.cs)); }
  }
  for (int i = 0; i < s.ni; i++) M.idx[M.ni + i] = s.idx[i] + o; M.n += s.n; M.ni += s.ni;
}
static void obox(Mesh& M, double cx, double cz, double ux, double uz, double hu, double hn, double y0, double y1, int cell, int col) {
  const double nx = -uz, nz = ux; const auto c = [&](double a, double b) { return ::game::vil::P3{cx + ux * a + nx * b, 0, cz + uz * a + nz * b}; }; const ::game::vil::P3 P[4] = {c(-hu, hn), c(hu, hn), c(hu, -hn), c(-hu, -hn)};
  for (int k = 0; k < 4; k++) { const ::game::vil::P3 p = P[k], q = P[(k + 1) % 4]; M.plain({p.x, y0, p.z}, {q.x, y0, q.z}, {q.x, y1, q.z}, {p.x, y1, p.z}, cell, col); }
  M.plain({P[0].x, y1, P[0].z}, {P[1].x, y1, P[1].z}, {P[2].x, y1, P[2].z}, {P[3].x, y1, P[3].z}, cell, col);
}
// (sides and top, no bottom)
static void box(Mesh& M, double cx, double y0, double cz, double w, double h, double d, int cell, int col) {
  const double x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
  M.plain({x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}, {x0, y1, z1}, cell, col); M.plain({x1, y0, z1}, {x1, y0, z0}, {x1, y1, z0}, {x1, y1, z1}, cell, col);
  M.plain({x1, y0, z0}, {x0, y0, z0}, {x0, y1, z0}, {x1, y1, z0}, cell, col); M.plain({x0, y0, z0}, {x0, y0, z1}, {x0, y1, z1}, {x0, y1, z0}, cell, col);
  M.plain({x0, y1, z1}, {x1, y1, z1}, {x1, y1, z0}, {x0, y1, z0}, cell, col);
}

// ---- a site as it was built, kept in its World's module, where what draws it finds it (sited.h): its walls (a Mesh), its lamps' points, a lot's ground (the stunt park's pad); made: how often (a slab is built again for
// another stand; was: what a slab was built from, so the same stand's isn't built again). OUT, for the page to copy before the next call: runs of numbers and of collision triangles, where each lies and how many
struct Site { uptr OUT[4]; Mesh SM; Row<float> lampP, lampC, lotP, lotC, lotU; Row<u32> lotI; Row<double> nums, coll; u32 made; double was[12]; }; struct Building { Site* s; }; OF_PLACE(Building, theSite) // (the one being built)
#define SITEB (*::game::sites::theSite().s)
static void begin(Site* S) { if (!S) { S = (Site*)halloc(sizeof(Site)); memset((void*)S, 0, sizeof(Site)); } theSite().s = S; S->made++; vil::tables(); SITEB.SM.clear(); SITEB.SM.frame(0, 0, 0, 1, 0); SITEB.SM.lyOff = 0; SITEB.SM.seed = 0; SITEB.lampP.n = SITEB.lampC.n = 0; SITEB.nums.n = 0; SITEB.coll.n = 0; }
static Site* done() { SITEB.OUT[0] = (uptr)SITEB.nums.p; SITEB.OUT[1] = (uptr)SITEB.nums.n; SITEB.OUT[2] = (uptr)SITEB.coll.p; SITEB.OUT[3] = (uptr)SITEB.coll.n; return &SITEB; }
static void rid(Site* S) { S->SM.free(); void* L[] = {S->lampP.p, S->lampC.p, S->lotP.p, S->lotC.p, S->lotU.p, S->lotI.p, S->nums.p, S->coll.p}; for (void* p : L) hfree(p); hfree(S); theSite().s = 0; }
static void lamp(double x, double y, double z, const double* c) { SITEB.lampP.push(x); SITEB.lampP.push(y); SITEB.lampP.push(z); for (int k = 0; k < 3; k++) SITEB.lampC.push(c[k]); }

// ---- collision triangles (collide.js CollisionMesh: 20 numbers each)
// a stored model's, standing at (ox, oy, oz), turned about y (c, s), written over a copy of them
static void stand(double* r, int n, double ox, double oy, double oz, double c, double s) {
  for (double* e = r + n * 20; r < e; r += 20) {
    for (int k = 0; k < 9; k += 3) { const double x = r[k], z = r[k + 2]; r[k] = ox + (x * c + z * s); r[k + 1] += oy; r[k + 2] = oz + (-x * s + z * c); }
    for (int k = 11; k < 20; k += 3) { const double x = r[k], z = r[k + 2]; r[k] = x * c + z * s; r[k + 2] = -x * s + z * c; }
  }
}
// a triangle of the page's own, flat (tri with no vertex normals)
static void collTri(V3 a, V3 b, V3 c, int type, double depth) {
  V3 n = cross(b - a, c - a); const double l = hyp3(n.x, n.y, n.z); if (l < 1e-9) return; n = {n.x / l, n.y / l, n.z / l};
  const double r[20] = {a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, (double)type, depth, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z}; for (double v : r) SITEB.coll.push(v);
}

// ---- where a park stands (placeBuilt.h): its origin and its turn, what is made for it, for what draws it (sited.h) and for the page (src/placeK.js parkAt reads it in this order)
struct Park {
  double there, yaw, cs, sn, hide; V3 O, start; double box[4], nBare, rect[2][4]; const char* signs; Site* lot; models::Text model; Row<double> palms; // (hide: drawn from no farther off; box: its bounds, rect: where nothing grows, both in its own frame (x0, x1, z0, z1); palms: x, z, how high, each)
  V3 at(V3 p) const { return O + way(p); } V3 way(V3 d) const { return {d.x * cs + d.z * sn, d.y, -d.x * sn + d.z * cs}; }
  void bare(double x0, double x1, double z0, double z1) { double* r = rect[(int)nBare++]; r[0] = x0; r[1] = x1; r[2] = z0; r[3] = z1; }
};
// a helipad on its roof (src/helipad.js reads it in this order): the roof's long axis, the deck's middle, the end the stair house is at, a helicopter's heading, how far along the roof, half its length and width; the roof's height, the deck's, half its size; its windsock
struct Deck { double ux, uz, x, z, back, heading, off, hl, hw, roof, y, D, sock[3]; i32 start; char name[32]; models::Text model; V3 at(double u, double h, double w) const { return {x + ux * u - uz * w, h, z + uz * u + ux * w}; } };
struct Decks { Deck d[8]; i32 n; };

// ---- the launch complex
struct Frame { double x, z, cs, sn; V3 at(double lx, double lz, double y = 0) const { return {x + lx * cs + lz * sn, y, z - lx * sn + lz * cs}; } };
struct Keepout { // (the airfield the site keeps clear of, as the page lays it out; near: World.roadHash)
  double half, raise, spill, site, alsHalf, alsStart, alsRows, alsStep, locZ; const double *rw, *fence; int nRw, nFence; const double* gate;
  double C; int i0, j0, nI, nJ; const i32* start; const double* road;
  bool nearRoad(double x, double z, double d) const { // (ground.js nearRoadIn)
    const int cx = (int)fl(x / C), cz = (int)fl(z / C), R = (int)__builtin_ceil(d / C);
    for (int i = cx - R > i0 ? cx - R : i0; i <= (cx + R < i0 + nI - 1 ? cx + R : i0 + nI - 1); i++) for (int j = cz - R > j0 ? cz - R : j0; j <= (cz + R < j0 + nJ - 1 ? cz + R : j0 + nJ - 1); j++) {
      const int c = (j - j0) * nI + i - i0; for (int k = start[c] * 3, e = start[c + 1] * 3; k < e; k += 3) { const double u = road[k] - x, v = road[k + 1] - z, r = d + road[k + 2]; if (u * u + v * v < r * r) return true; } }
    return false;
  }
  static bool paved(double x, double z) { // (World.isPaved)
    const double az = ab(z), L = MAPD.rwyLen / 2;
    if (x > 60 && x < 100 && az < L) return true; if (x > 20 && x < 100 && (ab(z - L + 20) < 15 || ab(z + L - 20) < 15 || az < 15)) return true;
    if (x > 100 && x < 330 && az < 200) return true; return x > -180 && x < -20 && (ab(z - L + 20) < 11 || ab(z + L - 20) < 11 || az < 11);
  }
  bool clear(double x, double z, double m) const { // of the runways, their lights and localizers, the gate road, the apron and buildings, the windsock; inside the fence
    for (const double* r = rw; r < rw + nRw * 3; r += 3) if (ab(x - r[0]) < r[2] / 2 + 140 + m && ab(z) < r[1] / 2 + 220 + m) return false;
    for (const double* r = rw; r < rw + nRw * 3; r += 3) if (ab(x - r[0]) < alsHalf + 10 + m && z > 0 && z < r[1] / 2 + alsStart + alsRows * alsStep + 20 + m) return false;
    for (const double* r = rw; r < rw + nRw * 3; r += 3) if (ab(x - r[0]) < 40 + m && z < 0 && z > -r[1] / 2 - locZ - 20 - m) return false;
    if (gate && x > 300 - m && x < gate[0] + 70 + m && ab(z - gate[1]) < 30 + m) return false;
    if (x > 40 - m && x < 450 + m && ab(z) < 270 + m) return false;
    if (hyp2(x + 45, z - 600) < 30 + m) return false;
    for (const double* f = fence; f < fence + nFence * 4; f += 4) if (x > f[0] + m && x < f[1] - m && z > f[2] + m && z < f[3] - m) return true; // (inFence(x, z, -m))
    return false;
  }
  // flat enough, dry, clear of what stands about: how far its core and all of it rise; false: no
  bool test(double x, double z, bool strict, double& core, double& all) const {
    static const double R[6][2] = {{0, 1}, {10, 8}, {20, 10}, {32, 12}, {44, 14}, {0, 16}};
    double l = INF, h = -INF, lC = INF, hC = -INF;
    for (int q = 0; q < 6; q++) { const double r = q < 5 ? R[q][0] : site; const int n = (int)R[q][1];
      for (int k = 0; k < n; k++) {
        const double a = ((double)k / n) * 3.141592653589793 * 2 + r * 0.1, px = x + fcos(a) * r, pz = z + fsin(a) * r; const At g = groundAt(px, pz, INF);
        if (g.type == T_WATER || g.type == T_RUNWAY || paved(px, pz)) return false;
        if (strict && nearRoad(px, pz, 4)) return false;
        Found f; HITS.at({px, g.h + 2, pz}, true, f); if (f.what) return false;
        l = lo(l, g.h); h = hi(h, g.h); if (r <= 20) { lC = lo(lC, g.h); hC = hi(hC, g.h); }
      } }
    if (strict && (hC - lC > 1.2 || h - l > 3.5)) return false; core = hC - lC; all = h - l; return true;
  }
  // the flattest clear spot in the airfield's cleared zone, well off the runways and beside the middle of the field
  void find(double& bx, double& bz, double& score) const {
    for (int strict = 1; strict >= 0; strict--) {
      bool found = false;
      for (double x = -380 + site; x <= 580 - site; x += 20) for (double z = -1250 + site; z <= 1250 - site; z += 20) {
        if (!clear(x, z, site)) continue; double d = INF; for (const double* r = rw; r < rw + nRw * 3; r += 3) d = lo(d, ab(x - r[0]));
        const double pre = ab(d - 330) * 0.03 + ab(ab(z) - 600) * 0.01 + (z > 0 ? 0.5 : 0); if (found && pre > score) continue;
        double core, all; if (!test(x, z, strict != 0, core, all)) continue; const double s = pre + core * 30 + all * 4; if (!found || s < score) { found = true; bx = x; bz = z; score = s; }
      }
      if (found) return;
    }
    bx = 360; bz = -650; score = INF;
  }
};
}
// The launch complex: found, and everything about it that stands for good, into L and the mesh. d: half the slab, its height over the ground, the spillway, the
// site's room, the approach lights' half width, start, rows, step, the localizer's distance, the gate (whether, x, z; 2: no gate, the complex's own spot), the runways (n; x, length, width each), the
// fence's parts (n; x0, x1, z0, z1 each), the roads' cells (size, first cell, cells across), then the pieces (n; each x, z, lamps (n; x, y, z, colour), solids
// (n; x, z, r, y0, y1)). shapes: a piece's stored shape each. nums out: x, z, angle, cos, sin, lowest, highest ground, the slab's top, the trench's floor, then solids
EX(sbPad) sites::Site* sbPad(Launch* L, const double* d, const sites::Stored* shapes, const i32* start, const double* road, u32 seed) {
  using namespace sites; begin(0); Keepout F{d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8]}; const double* p = d + 9; if (p[0]) F.gate = p + 1; p += 3;
  F.nRw = (int)*p++; F.rw = p; p += F.nRw * 3; F.nFence = (int)*p++; F.fence = p; p += F.nFence * 4; F.C = p[0]; F.i0 = (int)p[1]; F.j0 = (int)p[2]; F.nI = (int)p[3]; F.nJ = (int)p[4]; p += 5; F.start = start; F.road = road;
  double x, z, score; if (d[9] == 2) { x = d[10]; z = d[11]; } else F.find(x, z, score); // (a real airport's has its spot: airportPlan.h)
  const double half = F.half, yaw = jatan2(x - 100, z), cs = fcos(yaw), sn = fsin(yaw); const Frame at{x, z, cs, sn}; // (the trench, local +z, points away from the airfield)
  double low = INF, high = -INF; for (double i = -half; i <= half; i += half / 4) for (double j = -half; j <= half + F.spill; j += half / 4) { const V3 q = at.at(i, j); const double h = gridAt(q.x, q.z); low = lo(low, h); high = hi(high, h); }
  const double top = high + F.raise, floor = high + 0.05;
  const double site[9] = {x, z, yaw, cs, sn, low, high, top, floor}; for (double v : site) SITEB.nums.push(v);
  L->x = x; L->z = z; L->cs = cs; L->sn = sn; L->yaw = yaw; L->half = half; L->top = top; L->floor = floor; L->dice.s = seed ? seed : 1; L->nSolid = 0;
  const auto solid = [&](double lx, double lz, double r, double y0, double y1) { const double v[5] = {lx, lz, r, y0, y1}; for (double a : v) SITEB.nums.push(a); if (L->nSolid < Launch::SOLIDS) L->solid[L->nSolid++] = {lx, lz, r, y0, y1}; };
  Mesh& M = SITEB.SM; const int nPiece = (int)*p++;
  for (int k = 0; k < nPiece; k++) { // the masts, the blockhouse, the tanks, the gas bottles, the water tower: each on the ground where it stands
    const double lx = p[0], lz = p[1]; p += 2; V3 q = at.at(lx, lz); q.y = gridAt(q.x, q.z); M.frame(q.x, q.y, q.z, cs, sn); append(M, shapes[k]);
    for (int n = (int)*p++; n; n--, p += 6) { const V3 w = at.at(p[0], p[2]); lamp(w.x, q.y + p[1], w.z, p + 3); }
    for (int n = (int)*p++; n; n--, p += 5) solid(p[0], p[1], p[2], q.y + p[3], q.y + p[4]);
  }
  { // pipes from the tanks along the ground to the pad
    const V3 a = at.at(33, -32), b = at.at(half, -6); const double y = gridAt(a.x, a.z), dx = b.x - a.x, dz = b.z - a.z, len = sq(dx * dx + dz * dz), ux = dx / len, uz = dz / len; M.frame(0, y, 0, 1, 0);
    for (int k = -1; k <= 1; k += 2) { const double o = k * 0.6; obox(M, (a.x + b.x) / 2 - uz * o, (a.z + b.z) / 2 + ux * o, ux, uz, len / 2, 0.2, 0.1, 0.5, CELL_METAL, 0xc8ccd2); }
  }
  { // spillway: concrete at the trench exit, following the ground
    const auto q = [&](double lx, double lz) { const V3 w = at.at(lx, lz); return ::game::vil::P3{w.x, hi(gridAt(w.x, w.z), low) + 0.06, w.z}; }; M.frame(0, 0, 0, 1, 0);
    for (int k = 0; k < 4; k++) { const double z0 = half + (k / 4.0) * F.spill, z1 = half + ((k + 1) / 4.0) * F.spill, w0 = 4 + (k / 4.0) * 6, w1 = 4 + ((k + 1) / 4.0) * 6;
      M.plain(q(-w0, z0), q(-w1, z1), q(w1, z1), q(w0, z0), CELL_CONC, k < 2 ? 0x55514c : 0x8a8680); }
  }
  return done();
}
// The slab and trench, sized for the stand (launchStand.js uprightStage's measures, d: its ring's inner and outer radius, its legs', its tower's x, z, width, top,
// its vehicle's axis x, z, the ramp's length and width), the tower told to L. low: the lowest ground under the pad. nums out: the trench's half width, the tower (x, z, half width, top). S: the one before, built again, or 0
EX(sbSlab) sites::Site* sbSlab(Launch* L, const double* d, double low, sites::Site* S) {
  using namespace sites; double key[12]; memcpy(key, d, 11 * sizeof(double)); key[11] = low; bool same = S != 0; for (int k = 0; same && k < 12; k++) same = key[k] == S->was[k];
  if (!same) { begin(S); memcpy(SITEB.was, key, sizeof key); } const double rIn = d[0], rOut = d[1], legR = d[2], half = L->half, RAMP = d[9], RW = d[10];
  const double w = hi(rIn * 0.98, lo(rIn * 1.15, legR * 0.7071067811865476 - 0.4)); // (wide enough for the deflector, narrow enough that the stand's legs stand on the slab either side)
  const double tx = d[3] - d[7], tz = d[4] - d[8], th = d[5] / 2 + 0.15, tt = L->top + d[6]; L->stands = 1; L->armT = L->turn = 0; L->tower[0] = tx; L->tower[1] = tz; L->tower[2] = th; L->tower[3] = tt; if (same) return S; /* (the same stand's, as after a Fly again) */
  Mesh& M = SITEB.SM; SITEB.nums.push(w); SITEB.nums.push(tx); SITEB.nums.push(tz); SITEB.nums.push(th); SITEB.nums.push(tt);
  const double y0 = low - 0.6 - L->top, F = L->floor - L->top; const int conc = 0xc4c0b8, dark = 0x4a4642; M.frame(L->x, L->top, L->z, L->cs, L->sn);
  box(M, -(half + w) / 2, y0, 0, half - w, -y0, 2 * half, CELL_CONC, conc); box(M, (half + w) / 2, y0, 0, half - w, -y0, 2 * half, CELL_CONC, conc); box(M, 0, y0, -(half + w) / 2, 2 * w, -y0, half - w, CELL_CONC, conc); // three blocks around the trench
  M.plain({-w, F, half}, {w, F, half}, {w, F, -w}, {-w, F, -w}, CELL_CONC, dark); // its floor and sooty walls
  M.plain({-w + 0.02, F, half}, {-w + 0.02, F, -w}, {-w + 0.02, 0, -w}, {-w + 0.02, 0, half}, CELL_CONC, 0x5a5652);
  M.plain({w - 0.02, F, -w}, {w - 0.02, F, half}, {w - 0.02, 0, half}, {w - 0.02, 0, -w}, CELL_CONC, 0x5a5652);
  M.plain({-w, F, -w + 0.02}, {w, F, -w + 0.02}, {w, 0, -w + 0.02}, {-w, 0, -w + 0.02}, CELL_CONC, 0x3a3632);
  const double R = hi(5, rOut * 2.6); // blast-scorched ring around the trench head, and a painted ring around the stand
  for (int k = 0; k < 24; k++) {
    const double a0 = (k / 24.0) * 3.141592653589793 * 2, a1 = ((k + 1) / 24.0) * 3.141592653589793 * 2; bool cut = false;
    const auto q = [&](double a, double r) { const ::game::vil::P3 p = {fcos(a) * r, 0.02, fsin(a) * r}; if (ab(p.x) < w + 0.05 && p.z > -w - 0.05) cut = true; return p; };
    const auto flat = [&](::game::vil::P3 a, ::game::vil::P3 b, ::game::vil::P3 c, ::game::vil::P3 e, int cell, int col) { M.quad(a, b, c, e, 0, 0, 1, 0, 1, 1, 0, 1, cell, col); };
    const ::game::vil::P3 q0 = q(a0, R), q1 = q(a1, R), q2 = q(a1, rOut + 0.3), q3 = q(a0, rOut + 0.3); if (!cut) flat(q3, q2, q1, q0, CELL_CONC, 0x8a8680);
    cut = false; const double r0 = R + 0.1, r1 = R + 0.5; const ::game::vil::P3 s0 = q(a0, r0), s1 = q(a1, r0), s2 = q(a1, r1), s3 = q(a0, r1); if (!cut && k % 2 == 0) flat(s0, s1, s2, s3, CELL_PLAIN, 0xf2b705);
  }
  const double g = low - L->top - 0.3, rw = RW / 2, rz = -half - RAMP; // ramp down to the ground on the -z side
  M.plain({rw, g, rz}, {-rw, g, rz}, {-rw, 0, -half}, {rw, 0, -half}, CELL_CONC, 0xb0aca4);
  M.tri({-rw, g, rz}, {-rw, g, -half}, {-rw, 0, -half}, 0, 0, 3, 0, 3, 0.4, CELL_CONC, 0xb0aca4);
  M.tri({rw, g, -half}, {rw, g, rz}, {rw, 0, -half}, 0, 0, 3, 0, 0, 0.4, CELL_CONC, 0xb0aca4);
  return done();
}
// a stored model's n collision triangles r (doubles, 20 each), stood where the model is (in place)
// (tests: where a site's lists lie: its walls' (Mesh) corners, normals, uv, colours, atlas's, indices, how many of each; its lamps' places, colours, how many; its lot's corners, colours, uv, indices, how many of each)
EX(siteLists) void siteLists(const sites::Site* S, u32* o) { const auto& M = S->SM; const void* p[13] = {M.pos, M.nor, M.uv, M.col, M.atl, M.idx, 0, 0, S->lampP.p, S->lampC.p, 0, S->lotP.p, S->lotC.p}; for (int k = 0; k < 13; k++) o[k] = (u32)(uptr)p[k]; o[6] = M.n; o[7] = M.ni; o[10] = (u32)S->lampP.n / 3; o[13] = (u32)(uptr)S->lotU.p; o[14] = (u32)(uptr)S->lotI.p; o[15] = (u32)S->lotP.n / 3; o[16] = (u32)S->lotI.n; }
EX(sbStand) void sbStand(double* r, int n, double ox, double oy, double oz, double c, double s) { sites::stand(r, n, ox, oy, oz, c, s); }
// Helipads on their pinned roofs (sites.js). d, per pad (10): the roof's long axis (x, z), middle (x, z), half length, height, where it looks (whether, x, z),
// the deck's half size; net: the safety net's width. o per pad (5): where the deck stands (x, z), which end the stair house is, the helicopter's heading, how far along the roof
EX(sbRoofs) void sbRoofs(const double* d, int n, double net, double* o) {
  for (int k = 0; k < n; k++, d += 10, o += 5) {
    const double ux = d[0], uz = d[1]; const bool look = d[6] != 0; const double v = look ? (d[7] - d[2]) * ux + (d[8] - d[3]) * uz : 0, s = !look ? 0 : v < 0 ? -1 : 1; // (towards the view, leaving room for the stair house behind)
    const double off = s * hi(0, d[4] - d[9] - net - 2), cx = d[2] + ux * off, cz = d[3] + uz * off, lx = look ? d[7] : cx + ux, lz = look ? d[8] : cz + uz;
    o[0] = cx; o[1] = cz; o[2] = s >= 0 ? -1 : 1; o[3] = jatan2(-(lx - cx), -(lz - cz)); o[4] = off;
  }
}
// The stunt park's pad: a cleared lot with a ragged edge (a rounded rectangle, its rim wobbled by noise), patchy, with darker worn ground along the track and the real
// ground's colour creeping in at the rim. d: its half sizes, the straights' half length, the turns' radius, the dirt's colour and the worn (linear); real: the ground's
// colour (linear) at every grid point, or none. Kept as the site's lot, to be drawn with the park's own earth
EX(sbStuntPad) sites::Site* sbStuntPad(u32 seed, const double* d, const double* real) {
  areset(); sites::begin(0); const double PX = d[0], PZ = d[1], *dirt = d + 4, *dirtD = d + 7; const Noise nz2(seed); Rnd r{911}; const double step = 6;
  const int nx = (int)jround((PX * 2) / step) + 1, nz = (int)jround((PZ * 2) / step) + 1, n = nx * nz; i32* at = anew<i32>(n); float *pos = anew<float>(n * 3), *color = anew<float>(n * 3), *uv = anew<float>(n * 2); u32* idx = anew<u32>(n * 6); int nv = 0, ni = 0;
  const auto rim = [&](double x, double z) { const double a = ab(x) / PX, b = ab(z) / PZ, a2 = a * a, b2 = b * b; return a2 * a2 * a + b2 * b2 * b - 0.12 * nz2.fbm(x / 40 + 3, z / 40, 3); };
  for (int j = 0, k = 0; j < nz; j++) for (int i = 0; i < nx; i++, k++) {
    at[k] = -1; const double x = -PX + i * step, z = -PZ + j * step, q = rim(x, z), grit = r(); if (q >= 1) continue;
    const double f = nz2.fbm(x / 70, z / 70 + 11, 4), worn = hi(1 - ab(ab(ab(z) - 39) - 19) / 16, 0) * (ab(x) < 125 ? 1 : 0), m = 0.9 + 0.22 * f + 0.05 * grit, t = smooth(1, 0.55, q);
    double cc[3]; for (int c = 0; c < 3; c++) { cc[c] = real ? real[k * 3 + c] : dirtD[c]; double v = dirt[c] * m; v += (dirtD[c] - v) * (0.35 * worn); cc[c] += (v - cc[c]) * t; }
    at[k] = nv; pos[nv * 3] = x; pos[nv * 3 + 1] = 0.03; pos[nv * 3 + 2] = z; for (int c = 0; c < 3; c++) color[nv * 3 + c] = cc[c]; uv[nv * 2] = x * 0.11; uv[nv * 2 + 1] = z * 0.11; nv++;
  }
  for (int j = 0; j < nz - 1; j++) for (int i = 0; i < nx - 1; i++) {
    const int a = j * nx + i, b = a + 1, c = a + nx, e = c + 1; if (at[a] < 0 || at[e] < 0) continue;
    if (at[b] >= 0) { idx[ni++] = at[a]; idx[ni++] = at[e]; idx[ni++] = at[b]; } if (at[c] >= 0) { idx[ni++] = at[a]; idx[ni++] = at[c]; idx[ni++] = at[e]; }
  }
  auto& L = SITEB; for (int k = 0; k < nv * 3; k++) { L.lotP.push(pos[k]); L.lotC.push(color[k]); } for (int k = 0; k < nv * 2; k++) L.lotU.push(uv[k]); for (int k = 0; k < ni; k++) L.lotI.push(idx[k]); return sites::done();
}
// The marina at its pinned spot: its docks' and house's meshes, what drives onto them (its ramps, then the docks' own triangles), and where its boats lie.
// d: x, z, the water's level, the angle, cos, sin, on a river, the chance's seed, then the model's numbers: the pier's z, y and length, the dock's z and y, the boat
// ramp's foot, the house (x, z, width, depth), the slips (n; x, z, angle), the tie (whether, x, z, angle).
// shapes: the docks', the house's, a mooring buoy's; lamps: nl of them, x, y over the water, z, colour. nums out: the house's floor, moorings (n; x, z, angle), boats (n; which (0..1 of the small, -1 the big), x, water, z, angle)
EX(sbMarina) sites::Site* sbMarina(const double* d, const sites::Stored* shapes, const double* lamps, int nl) {
  using namespace sites; begin(0); Mesh& M = SITEB.SM; const double x = d[0], z = d[1], wl = d[2], yaw = d[3], cs = d[4], sn = d[5]; const bool river = d[6] != 0; Rnd R{(u32)(i64)d[7]};
  const double pierZ = d[8], pierY = d[9], pierLen = d[10], dockZ = d[11], dockY = d[12], foot = d[13], hx = d[14], hz = d[15], w = d[16], dp = d[17]; const double* p = d + 18; const Frame at{x, z, cs, sn};
  const auto ground = [&](double lx, double lz) { const V3 q = at.at(lx, lz); return gridAt(q.x, q.z); };
  const auto water = [&](double lx, double lz) { if (!river) return wl; const V3 q = at.at(lx, lz); // (a real river's surface there, counting 30 m of bank: RealData.waterAt)
    int a, b; double best = wl, bd = INF, t, e; if (MAPD.river.at(q.x, q.z, a, b)) for (; a < b; a++) { const double* s = MAPD.seg + MAPD.river.list[a] * 8; if (mapped::onPiece(s, q.x, q.z, 30, t, e) && e < bd) { bd = e; best = s[2] + (s[6] - s[2]) * t; } } return best; };
  M.frame(x, wl, z, cs, sn); append(M, shapes[0]);
  double base = INF; for (int i = -1; i <= 1; i += 2) for (int j = -1; j <= 1; j += 2) base = lo(base, ground(hx + i * w / 2, hz + j * dp / 2)); base = hi(base, water(hx, hz) + 0.4); // the boathouse: its floor over its highest corner's ground, clear of the water
  { const V3 q = at.at(hx, hz); M.frame(q.x, base, q.z, cs, sn); append(M, shapes[1]); } SITEB.nums.push(base);
  // a sloping ramp from (z0, y0) up to (z1, y1), x0..x1 wide (drawn and drivable)
  const auto ramp = [&](double x0, double x1, double z0, double y0, double z1, double y1, int col) {
    M.frame(x, 0, z, cs, sn); M.plain({x0, y0, z0}, {x0, y1, z1}, {x1, y1, z1}, {x1, y0, z0}, CELL_CONC, col);
    const double yl = lo(y0, y1) - 1.2; M.plain({x0, yl, z0}, {x0, yl, z1}, {x0, y1, z1}, {x0, y0, z0}, CELL_CONC, 0x8a8680); M.plain({x1, yl, z1}, {x1, yl, z0}, {x1, y0, z0}, {x1, y1, z1}, CELL_CONC, 0x8a8680); // the sides
    const V3 a = at.at(x0, z0, y0), b = at.at(x1, z0, y0), c = at.at(x1, z1, y1), e = at.at(x0, z1, y1);
    if (cross(b - a, c - a).y < 0) { collTri(a, c, b, 0, 1.2); collTri(a, e, c, 0, 1.2); } else { collTri(a, b, c, 0, 1.2); collTri(a, c, e, 0, 1.2); }
  };
  int nMoor = 0; double moor[2][3];
  if (river) {
    ramp(-1.2, 1.2, -6, ground(0, -6) + 0.05, dockZ, wl + dockY, 0xb0aca4); // gangway from the bank
    ramp(36, 42, -14, ground(39, -14) + 0.05, 12, wl + foot, 0x9a968e); // boat ramp: concrete down the bank beside the dock
  } else {
    ramp(-1.6, 1.6, -14, hi(ground(0, -14) + 0.03, wl + 0.3), pierZ, wl + pierY, 0xb0aca4); // up onto the pier
    ramp(hx - 3, hx + 3, -5.5, base - 0.05, 9, wl - 1.4, 0x9a968e); // the boathouse's slipway down into the water
    for (int sx = -1; sx <= 1; sx += 2) { const double lx = sx * (30 + R() * 8), lz = pierLen * (0.45 + R() * 0.25); if (ground(lx, lz) >= wl - 2.5) continue; // mooring buoys
      const V3 q = at.at(lx, lz); M.frame(q.x, wl, q.z, cs, sn); append(M, shapes[2]); double* m = moor[nMoor++]; m[0] = lx; m[1] = lz - 4.5; m[2] = R() * 0.6 - 0.3; }
  }
  SITEB.nums.push(nMoor); for (int k = 0; k < nMoor; k++) for (double v : moor[k]) SITEB.nums.push(v);
  const int nSlip = (int)*p++; const double *slips = p, *tie = p + nSlip * 3; const int count = SITEB.nums.n; SITEB.nums.push(0); int nBoat = 0;
  const auto boat = [&](double pick, double lx, double lz, double a) { const V3 q = at.at(lx, lz); SITEB.nums.push(pick); SITEB.nums.push(q.x); SITEB.nums.push(water(lx, lz)); SITEB.nums.push(q.z); SITEB.nums.push(yaw + a); nBoat++; };
  for (const double* s = slips; s < tie; s += 3) if (R() < 0.75) { const double pick = R(); boat(pick, s[0], s[1], s[2] + (R() - 0.5) * 0.08); }
  for (int k = 0; k < nMoor; k++) boat(R(), moor[k][0], moor[k][1], moor[k][2]);
  if (tie[0]) boat(-1, tie[1], tie[2], tie[3]);
  for (int k = 0; k < nl; k++, lamps += 6) { const V3 q = at.at(lamps[0], lamps[2]); lamp(q.x, wl + lamps[1], q.z, lamps + 3); } SITEB.nums.p[count] = nBoat; return done();
}
}

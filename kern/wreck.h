// Buildings knocked about (src/destruction.js is the page's side): what a blow does to one, holes, floors coming down, a tower's top toppling
// off, and what is left: chunks, glass, mounds, scorch marks, burnt hollows, fires. A building is known here once something has touched it
// (House); what the page alone knows (its vertices, which entry stands where) is asked for a few times a blow, never once a frame:
//  - all of the debris is stepped in one pass, on the ground in this memory; what has come to rest costs nothing
//  - what is drawn is written as the renderer's own records, and only in a frame in which something moved
//  - a damaged building's cut and holes are a row of D, the table its walls are cut by (buildings.js DMG)
#pragma once
#include "traffic.h"
#include "stream.h"
#include "fx.h"
namespace game {
// what the page is asked: the building at x, y, z (its number here, told to us by wrAdd if new; -1 none); what stands within a of x, z (Near
// rows: O[0] where, ours to free; how many); row a's building; building a's vertices marked x; building a no taller than up to y = x; row a the same
enum { ASK_HIT, ASK_NEAR, ASK_ROW, ASK_FLAG, ASK_TOP, ASK_LOWER };
#ifdef __wasm__
IMPORT(wreck) double p_wreck(int what, double a, double x, double y, double z);
#else
double p_wreck(int, double, double, double, double) { return -1; }
#endif
PAGE_ASK(double, wreck, (int what, double a, double x, double y, double z), (what, a, x, y, z))
static const double K_BLD = 800, K_HOLE = 9000, G_ = 9.81; // J for each m3 of a building: what brings it down; for each m3 punched out of it
static const int SLOTS = 256, HOLES = 3, DROW = (1 + HOLES) * 4, HEAPS = 64, MARKS = 48, TOPS = 3, LATER = 32, FIRES = 96, NOTES = 64;
struct Block { double x, z, ux, uz, hl, hw; };
struct Near { double cx, y, cz, h; Block b; double kind, id; }; // (kind: 1 a building, 2 what only gets lower with its tower; id: -1 not known here yet)
struct Skin { i32 cell, glass; V3 wall, roof; }; // (its walls' picture, and the colours of its walls and roof)
struct Fall { i32 on, full, quiet, heap; double from, to, T, t, acc, dacc, base, jag; V3 dir; };
enum { K_PLAIN, K_TANK, K_FUEL, K_SILO };
struct House {
  i32 id, kind, slot, flag, nh, np, down, top, done, hitBy; Block b; Block* part; double y0, y1, h, V, hp, E, cut, rubble, born, lastHit, lastE, give, hole[HOLES][4]; Skin s; Fall a;
};
struct Shed { V3 p, v, w, s; Qt q; double age, life; V3 c; u8 st, cell, shade; }; // (st: 0 none, 1 flying, 2 at rest)
struct Bits { Shed* p; i32 cap, i, used, moved; };
struct Heap { double x, y, z, sx, sz, h, yaw, e; V3 c; i32 cell, on; };
struct Mark { double x, y, z, r, yaw; };
struct Hollow { double x, y, z, r, y0, y1; Block b; i32 of, k; }; // (of: -1 none)
struct Blaze { double x, y, z, k, t, life, smoke; };
struct Later { double t, E; i32 id; V3 p, dir; };
struct Slab3 { double x, y, z, cu, cv, hl, hh, hw; };
struct Top { i32 uid, id, phase, nb, nc, pad; double H, hx, hz, rad, th, om, t, release, vol, mass; V3 at, v, w, pivot, axis, c0; Qt q, q0; Slab3* b; V3 c[48]; Row<i32> hit; };
struct Note { double kind, x, y, z, power, size, id, fuel; }; // (kind: 0 a blow, 1 something starts to come down, 2 it has)
enum { R_WALL, R_SIDE, R_PANE, R_HEAP, R_SHARD, R_MARK, RECS };

struct Wreck {
  i32 nHouse, uid, slate, concrete, gravel, cobble, seam, asphalt, hver, nFire, nLater, nNote, nTop, nCell, ringH, ringM, ringC, dChanged, hChanged, changed, nHollow, maxFire, nFree; double dust, time; Fx* fx;
  Row<House*> H; Row<i32> falling; Bits chunk, shard; Heap heap[HEAPS]; i32 capH; Mark mark[MARKS]; Hollow hollow[MARKS]; Blaze fire[FIRES]; Later later[LATER]; Top top[TOPS]; Note note[NOTES];
  float D[SLOTS * DROW]; i32 owner[SLOTS]; u8 spare[SLOTS]; float* look; Out out[RECS]; float hrec[MARKS * 20];

  static double ground(double x, double z) { double h; int k; return squares::MAP.on && squares::land(x, z, h, k) ? h : todayAt(x, z); }
  static double sea() { return W.water == W.water ? W.water : -1e9; }
  static double root3(double x) { x = lo(x, 4096); if (x <= 0) return 0; double r = 16; for (int k = 0; k < 40; k++) { const double q = r - (r - x / (r * r)) / 3; if (q >= r) break; r = q; } return r; } // (up to 16: no hole is bigger)
  static V3 unitOr(V3 v, V3 e) { const double l = len(v); return l > 1e-9 ? v * (1 / l) : e; }
  static Qt anyWay() { return mul(mul(turnAbout({1, 0, 0}, rnd() * 6.3), turnAbout({0, 1, 0}, rnd() * 6.3)), turnAbout({0, 0, 1}, rnd() * 6.3)); }
  static bool in(const Block& b, double x, double z, double pad = 0) { const double dx = x - b.x, dz = z - b.z; return ab(dx * b.ux + dz * b.uz) < b.hl + pad && ab(-dx * b.uz + dz * b.ux) < b.hw + pad; }

  // ---- all as it was at the start (the page puts the buildings' heights and vertices back)
  void clear() {
    for (int k = 0; k < H.n; k++) { hfree(H.p[k]->part); hfree(H.p[k]); } H.n = 0; falling.n = 0; for (int k = 0; k < nTop; k++) drop(top[k]); nTop = nFire = nLater = nNote = 0; time = 0; ringH = ringM = ringC = 0;
    memset(chunk.p, 0, chunk.cap * sizeof(Shed)); memset(shard.p, 0, shard.cap * sizeof(Shed)); chunk.i = chunk.used = shard.i = shard.used = 0; memset(heap, 0, sizeof heap); memset(mark, 0, sizeof mark); memset(hollow, 0, sizeof hollow); for (Hollow& h : hollow) h.of = -1;
    memset(D, 0, sizeof D); for (int s = 0; s < SLOTS; s++) { D[s * DROW] = 1e9f; owner[s] = -1; } nFree = 0; for (int s = SLOTS - 2; s >= 1; s--) spare[nFree++] = (u8)s; dChanged = hChanged = changed = 1;
  }
  static void drop(Top& t) { hfree(t.b); hfree(t.hit.p); t.b = 0; t.hit = {}; }
  void say(int kind, V3 p, double power, double size, int id, int fuel = 0) { if (nNote < NOTES) note[nNote++] = {(double)kind, p.x, p.y, p.z, power, size, (double)id, (double)fuel}; }

  // ---- debris
  Shed& piece(Bits& B, V3 p, V3 v, V3 s, int cell, V3 c, double spin) {
    Shed& b = B.p[B.i]; B.i = (B.i + 1) % B.cap; if (B.used < B.cap && B.i == 0) B.used = B.cap; else if (B.i > B.used) B.used = B.i;
    b = {p, v, {jig(spin), jig(spin), jig(spin)}, s, anyWay(), 0, 0, c, 1, (u8)cell, (u8)(rnd() * 255)}; changed = 1; return b;
  }
  void step(Bits& B, double dt, bool glass) {
    const double wl = sea(), drag = glass ? 1.6 : 0.05, kx = 1 - drag * dt, ky = 1 - drag * 0.5 * dt;
    for (int k = 0; k < B.used; k++) {
      Shed& b = B.p[k]; if (!b.st) continue; b.age += dt; if (b.st == 2) { if (glass && b.age > b.life) { b.st = 0; changed = 1; } continue; } changed = 1; // (at rest: glass is swept up, rubble stays)
      V3 &p = b.p, &v = b.v, &w = b.w; v.x *= kx; v.z *= kx; v.y = v.y * ky - G_ * dt; if (glass && v.y < -14) v.y = -14; p = p + v * dt; // (thin plates flutter down)
      const double wl2 = len(w); if (wl2 > 1e-4) b.q = unit(mul(turnAbout(w * (1 / wl2), wl2 * dt), b.q));
      const double r = glass ? 0.05 : lo(b.s.x, lo(b.s.y, b.s.z)) * 0.45, g = ground(p.x, p.z);
      if (g < wl && p.y < wl) { if (!glass && b.s.x > 0.8 && fx) fx->spray({p.x, wl, p.z}, lo(20, -v.y)); b.st = 0; continue; }
      if (p.y - r < g) {
        p.y = g + r; if (v.y < 0) { const double hard = -v.y; v.y = hard > 3 && !glass ? hard * 0.25 : 0; v.x *= 0.55; v.z *= 0.55; w = w * 0.5; if (!glass && hard > 7 && b.s.x > 0.9 && fx && rnd() < 0.35) fx->dust({p.x, g, p.z}, {v.x, 0, v.z}, 3, 2); }
        if (len(v) < (glass ? 1.5 : 0.9)) { b.st = 2; v = {0, 0, 0}; b.age = 0; b.life = 2 + rnd() * 3; }
      }
      if (b.age > 25) { b.st = 2; b.age = 0; b.life = 1; } // (never tumbling for ever)
    }
  }
  static V3 tint(V3 c, double k) { return {lo(1, c.x * k), lo(1, c.y * k), lo(1, c.z * k)}; }
  static V3 mix3(V3 a, V3 b, double t) { return a + (b - a) * t; }
  static V3 pane(const Skin& s) { if (!s.glass) return {0.85, 0.92, 1}; const double r = 0.75 + rnd() * 0.25; return {r, 0.9 + rnd() * 0.1, 1}; }
  static V3 dustOf(const Skin& s) { return mix3(s.wall, {0.4564, 0.4125, 0.3515}, 0.6); }
  void chunkOf(const Skin& s, double pRoof, V3 p, V3 v, V3 size, double spin) { const bool r = rnd() < pRoof; piece(chunk, p, v, size, r ? slate : s.cell, r ? tint(s.roof, 1.6) : s.wall, spin); }

  // ---- a building's row of D: its cut and holes; 255: gone altogether
  void mark_(House& B, int v) { B.flag = v; m_wreck(ASK_FLAG, B.id, v, 0, 0); }
  void wipe(int s) { memset(D + s * DROW, 0, DROW * 4); D[s * DROW] = 1e9f; owner[s] = -1; dChanged = 1; }
  int slotFor(House& B) {
    if (B.slot) return B.slot;
    if (!nFree) { House* old = 0; for (int s = 0; s < SLOTS; s++) if (owner[s] >= 0) { House* o = H.p[owner[s]]; if (o != &B && !o->a.on && (!old || o->born < old->born)) old = o; } if (!old) return 0; const int s = old->slot; wipe(s); old->slot = 0; mark_(*old, 255); spare[nFree++] = (u8)s; } // (all taken: the one damaged longest ago is simply gone, its rubble stays)
    const int s = spare[--nFree]; B.slot = s; wipe(s); owner[s] = B.id; D[s * DROW + 2] = 1; mark_(B, s); return s; // (its power out)
  }
  void cutAt(House& B, double y, double jag) { B.cut = y; const int s = slotFor(B); if (!s) return; D[s * DROW] = (float)y; D[s * DROW + 1] = (float)jag; dChanged = 1; m_wreck(ASK_TOP, B.id, hi(y - jag * 0.5, B.rubble), 0, 0); } // (solid down to the jagged stump, or the rubble)
  int holeAt(House& B, V3 c, double r) {
    const int s = slotFor(B); if (!s) return -1; int k = B.nh;
    if (k >= HOLES) { // (full: the nearest one grows to take this in)
      double bd = 1e9; for (int j = 0; j < HOLES; j++) { const double* q = B.hole[j]; const double d = len(V3{q[0], q[1], q[2]} - c); if (d < bd) { bd = d; k = j; } }
      const double* q = B.hole[k]; const V3 at = {q[0], q[1], q[2]}; const double R = hi(q[3], (bd + q[3] + r) / 2); c = bd > 0.01 ? at + (c - at) * ((R - q[3]) / bd) : at; r = lo(R, hi(B.b.hl, B.b.hw) * 1.2);
    } else B.nh++;
    const double v[4] = {c.x, c.y, c.z, r}; for (int i = 0; i < 4; i++) { B.hole[k][i] = v[i]; D[s * DROW + 4 + k * 4 + i] = (float)v[i]; } dChanged = 1; return k;
  }
  // the box of it p is in, or nearest
  static const Block& partAt(const House& B, V3 p) { const Block* m = &B.b; double bd = INF; for (int i = 0; i < B.np; i++) { const Block& q = B.part[i]; const double dx = p.x - q.x, dz = p.z - q.z, d = hi(ab(dx * q.ux + dz * q.uz) - q.hl, ab(-dx * q.uz + dz * q.ux) - q.hw); if (d < bd) { bd = d; m = &q; } } return *m; }
  // out of its face nearest p
  static V3 facing(const House& B, V3 p) {
    const Block& o = partAt(B, p); const double dx = p.x - o.x, dz = p.z - o.z, u = dx * o.ux + dz * o.uz, w = -dx * o.uz + dz * o.ux, pu = o.hl - ab(u), pw = o.hw - ab(w), py = lo(B.cut, B.y1) - p.y, su = u < 0 ? -1 : 1, sw = w < 0 ? -1 : 1;
    if (py < pu && py < pw) return {0, 1, 0}; return pu < pw ? V3{o.ux * su, 0, o.uz * su} : V3{-o.uz * sw, 0, o.ux * sw};
  }
  // is there a way through it at p: a hole, or it is coming down
  static bool open(const House& B, V3 p) { if (B.a.on && p.y > B.a.to + 1.5) return true; for (int k = 0; k < B.nh; k++) { const double* q = B.hole[k]; const V3 d = p - V3{q[0], q[1], q[2]}; if (dot(d, d) < q[3] * 0.85 * (q[3] * 0.85)) return true; } return false; }

  // ---- a blow
  // part of a vehicle in B at p, going v; light: a wing, a wheel: its own weight m2 only, unless the vehicle itself (at x, r round) is on its way in. -> how much of the
  // blow the vehicle takes (1: all of it, as from a wall); O[1]: the energy that went in (0: none, the same touch as before), O[2..5]: which way and how fast
  double impact(House& B, V3 p, V3 v, V3 x, double r, double m, double m2, bool light, int by) {
    O[1] = 0; const double sp = len(v); if (sp < 5) return 1; const V3 n = facing(B, p), dir = v * (1 / sp); const double vn = hi(ab(dot(v, n)), 0.35 * sp); if (light && !bound(B, x, dir, r + 8)) m = lo(m * 0.5, m2 * 4); double E = 0.5 * m * vn * vn; // (a glancing blow still digs in)
    if (B.hitBy == by && time - B.lastHit < 0.35) { if (E <= B.lastE * 1.05) return B.give; E -= B.lastE; B.lastE += E; } else { B.lastE = E; B.give = 1; }
    B.hitBy = by; B.lastHit = time; const double g = blow(B, E, p, dir, n, false); B.give = lo(B.give, g); O[1] = E; put(O + 2, dir); O[5] = sp; return B.give;
  }
  static bool bound(const House& B, V3 x, V3 d, double L) { const double t = lo(B.cut, B.y1); for (double s = 0; s <= L; s += 1) { const V3 p = x + d * s; if (!(p.y > B.y0 && p.y < t)) continue; if (!B.np) { if (in(B.b, p.x, p.z)) return true; } else for (int i = 0; i < B.np; i++) if (in(B.part[i], p.x, p.z)) return true; } return false; }
  // E joules into B at p, along dir, on a face whose way out is n; second: a knock-on, which knocks nothing on itself
  double blow(House& B, double E, V3 p, V3 dir, V3 n, bool second) {
    if (!fx) return 1; B.E += E; const double f = E / B.hp, F = B.E / B.hp, up = (p.y - B.y0) / B.h; const bool tall = B.h > 40; say(0, p, lo(1, sq(E / 4e7)), B.h, B.id); if (f > 0.05 && !B.done) special(B, p);
    if (B.down || (B.a.on && B.a.full)) { burst(B, p, dir, n, lo(E, 2e6)); return 0.7; } double give = 1;
    if (tall && !B.top && F >= 0.15 && F < 1.4 && up > 0.3) { behead(B, p, dir, n, up > 0.6); give = 0.65; }
    else if (F >= 1) { bringDown(B, dir); give = 0.6; }
    else { const Block& o = partAt(B, p); const double most = lo(lo(hi(o.hl, o.hw) * 0.9, lo(o.hl, o.hw) * 1.1), tall ? 16 : 8), r = lo(most, root3(3 * E / (4 * 3.141592653589793 * K_HOLE))); // (an L's wing: no more than the wing)
      if (r > 0.9) { const V3 c = p + n * (-r * 0.25); const int k = holeAt(B, c, r); if (k >= 0) burn(B, k, n.y > 0.5); give = 0.85; } } // (its middle a little inside: it goes in, not out)
    burst(B, p, dir, n, E); if (f > 2.5 && !second) spread(B, p, dir, lo(E - B.hp, 4e9)); return give;
  }
  void special(House& B, V3 p) {
    if (B.kind == K_TANK) { const V3 t = {B.b.x, lo(B.cut, B.y1) - 3, B.b.z}; fx->splash(t, 60); fx->splash(t, 40); for (int k = 0; k < 40; k++) fx->smoke.add(t.x + jig(4), t.y, t.z + jig(4), jig(10), 2 + rnd() * 10, jig(10), 2.5, 2, 8, 0.92, 0.95, 1, 0.8, 0.6, 9.8); }
    else if (B.kind == K_FUEL) { fx->explode(p, 2.2); light({p.x, B.y0 + 1, p.z}, 1.6, 80); say(0, p, 1, B.h, B.id, 1); }
    else if (B.kind == K_SILO) for (int k = 0; k < 50 * dust; k++) fx->smoke.add(p.x + jig(3), p.y + jig(3), p.z + jig(3), jig(9), 1 + rnd() * 6, jig(9), 6 + rnd() * 4, 2, 14, 0.92, 0.82, 0.5, 0.75, 0.7, -0.15);
    B.done = 1;
  }
  // debris, glass and dust out of it
  void burst(House& B, V3 p, V3 dir, V3 n, double E) {
    const Skin& L = B.s; const double k = lo(1, sq(E / 3e7)), size = 0.35 + 1.1 * k; const int nc = (int)jround((6 + 50 * k) * chunk.cap / 480), ng = (int)jround((L.glass ? 18 + 50 * k : 4 + 10 * k) * shard.cap / 260), nd = (int)jround((4 + 24 * k) * dust);
    for (int i = 0; i < nc; i++) { const double sp = 3 + rnd() * (6 + 14 * k), o = 0.6 + rnd(), s = size * (0.4 + rnd() * 0.9); const V3 at = {p.x + jig(1), p.y + jig(1), p.z + jig(1)}, v = {n.x * sp * o + dir.x * sp * 0.5 + jig(3), n.y * sp + rnd() * 6, n.z * sp * o + dir.z * sp * 0.5 + jig(3)}, sz = {s, s * (0.5 + rnd() * 0.6), s * (0.6 + rnd() * 0.6)};
      if (n.y > 0.5 && rnd() < 0.6) chunkOf(L, 1, at, v, sz, 6); else if (rnd() < 0.15) piece(chunk, at, v, sz, concrete, {0.784, 0.769, 0.737}, 6); else chunkOf(L, 0, at, v, sz, 6); }
    for (int i = 0; i < ng; i++) { const double sp = 3 + rnd() * 10; piece(shard, {p.x + jig(2), p.y + jig(2), p.z + jig(2)}, {n.x * sp + jig(4), rnd() * 5, n.z * sp + jig(4)}, {0.25 + rnd() * 0.5, 0.25 + rnd() * 0.6, 1}, 0, pane(L), 10); }
    if (ng > 3) for (int i = 0; i < 12; i++) fx->fire.add(p.x, p.y, p.z, n.x * 8 + jig(6), rnd() * 4, n.z * 8 + jig(6), 0.5 + rnd() * 0.6, 0.18, 0.05, 0.8, 0.95, 1, 1, 0.6, 9.8); // (glints)
    const V3 c = dustOf(L); for (int i = 0; i < nd; i++) fx->smoke.add(p.x + jig(1.5), p.y + jig(1.5), p.z + jig(1.5), n.x * (2 + rnd() * 7) + jig(2), 0.5 + rnd() * 2.5, n.z * (2 + rnd() * 7) + jig(2), 3 + rnd() * 4, 1.5 + 2 * k, 6 + 14 * k, c.x, c.y, c.z, 0.7, 0.8, -0.12);
  }
  // the burnt hollow behind a hole (one in a roof: only what is under it), no wider than the wing it is in
  void burn(House& B, int k, bool roof) {
    Hollow* h = 0; for (Hollow& q : hollow) if (q.of == B.id && q.k == k) h = &q; if (!h) { h = &hollow[ringC]; ringC = (ringC + 1) % MARKS; }
    const double* q = B.hole[k]; *h = {q[0], q[1], q[2], q[3] * 0.97, B.y0 - 1, (roof ? q[1] : lo(B.cut, B.y1)) + 0.2, partAt(B, {q[0], q[1], q[2]}), B.id, k}; h->b.hl += 0.15; h->b.hw += 0.15; hChanged = 1;
  }
  void unburn(const House& B) { for (Hollow& q : hollow) if (q.of == B.id) { q.of = -1; hChanged = 1; } }
  Near* around(double x, double z, double r, int& n) { n = (int)m_wreck(ASK_NEAR, r, x, 0, z); return n > 0 ? (Near*)(uptr)O[0] : 0; }
  // a big blow goes on into what stands round about: the hardest hit few, not the whole block
  void spread(House& B, V3 p, V3 dir, double E) {
    if (E <= 0) return; const double R = lo(70, 10 + sq(E) / 300); int n; Near* N = around(p.x + dir.x * R * 0.3, p.z + dir.z * R * 0.3, hi(B.b.hl, B.b.hw) + R, n); if (!N) return; struct Knock { double E, d; i32 i; } best[6]; int m = 0;
    for (int i = 0; i < n; i++) { const Near& e = N[i]; if (!((int)e.kind & 1) || e.id == B.id || e.y + e.h < p.y - 30) continue; const double d = hyp2(e.cx - p.x, e.cz - p.z) - hi(e.b.hl, e.b.hw); if (d > R) continue;
      const Knock k = {E * 0.3 * hi(0.1, 1 - hi(0, d) / R), hi(0, d), i}; if (m == 6 && best[5].E >= k.E) continue; int j = m < 6 ? m++ : 5; while (j > 0 && best[j - 1].E < k.E) { best[j] = best[j - 1]; j--; } best[j] = k; }
    const double t0 = time; for (int j = 0; j < m; j++) { const Near& e = N[best[j].i]; const int id = (int)m_wreck(ASK_ROW, best[j].i, 0, 0, 0); if (id < 0 || nLater == LATER) continue; const V3 q = {e.cx, lo(p.y, e.y + e.h * 0.6), e.cz}; later[nLater++] = {t0 + 0.15 + best[j].d / 45, best[j].E, id, q, unitOr({q.x - p.x, 0, q.z - p.z}, dir)}; }
    hfree(N);
  }

  // ---- coming down
  void light(V3 p, double k, double life) { if (nFire == FIRES) { int o = 0; for (int i = 1; i < nFire; i++) if (fire[i].t > fire[o].t) o = i; fire[o] = fire[--nFire]; } fire[nFire++] = {p.x, p.y, p.z, k, 0, life * (0.7 + rnd() * 0.6), 90 + rnd() * 60}; }
  void scorch(double x, double y, double z, double r) { mark[ringM] = {x, y + 0.15, z, r, rnd() * 6.3}; ringM = (ringM + 1) % MARKS; changed = 1; }
  // rubble over a building's floor (e: how much of it is there yet)
  int heapOf(const Block& b, const Skin& s, double y, double h, double e) {
    const int k = ringH; ringH = (ringH + 1) % capH; heap[k] = {b.x, y - 0.3, b.z, b.hl * 1.08, b.hw * 1.08, h, jatan2(-b.uz, b.ux), hi(0.02, e), mix3(s.wall, {0.1441, 0.1274, 0.107}, 0.55) * 0.8, rnd() < 0.5 ? gravel : cobble, 1}; changed = 1; return k;
  }
  void grow(int k, double e) { heap[k].e = hi(0.02, e); changed = 1; }
  // slabs of wall and roof lying on it
  void pile(const House& B, const Heap& M) {
    const int n = (int)lo(40, jround((8 + sq(B.V) * 0.25) * chunk.cap / 480)); const double cs = fcos(M.yaw), sn = fsin(M.yaw);
    for (int i = 0; i < n; i++) {
      const double a = rnd() * 6.28, r = sq(rnd()) * 0.85, lx = fcos(a) * r * M.sx, lz = fsin(a) * r * M.sz, s = 0.8 + rnd() * (1.2 + lo(3, sq(B.V) / 60)); const bool roof = rnd() < 0.3;
      Shed& b = piece(chunk, {M.x + lx * cs + lz * sn, M.y + M.h * sq(hi(0, 1 - r * r)) * 0.85, M.z - lx * sn + lz * cs}, {0, 0, 0}, {s, s * 0.4, s * 0.8}, roof ? slate : B.s.cell, roof ? tint(B.s.roof, 1.6) : B.s.wall, 0);
      b.p.y = hi(b.p.y, ground(b.p.x, b.p.z)); b.st = 2; b.q = mul(mul(turnAbout({1, 0, 0}, jig(0.6)), turnAbout({0, 1, 0}, rnd() * 6.3)), turnAbout({0, 0, 1}, jig(0.6)));
    }
  }
  void bringDown(House& B, V3 dir) {
    if (B.down || (B.a.on && B.a.full)) return; unburn(B); B.nh = 0; if (B.slot) { memset(D + B.slot * DROW + 4, 0, HOLES * 16); dChanged = 1; }
    const double from = lo(B.cut, B.y1), rh = lo(lo(14, hi(1.4, lo(B.b.hl, B.b.hw) * 0.7)), 1.2 + B.h * 0.1), T = lo(9, hi(1.4, 0.9 + sq(hi(0, from - B.y0) / G_) * 1.4)); B.rubble = B.y0 + rh * 0.7;
    if (!B.a.on) falling.push(B.id); B.a = {1, 1, 0, heapOf(B.b, B.s, B.y0, rh, 0.02), from, B.y0 + 0.6, T, 0, 0, 0, B.y0, 2 + lo(4, B.h * 0.05), dir}; follow(B); say(1, {B.b.x, B.y0, B.b.z}, 0, B.h, B.id);
  }
  // a tall tower hit high up: its top topples off, or the floors above come down onto what's left
  void behead(House& B, V3 p, V3 dir, V3 n, bool over) {
    B.top = 1; unburn(B); const double cut = hi(B.y0 + B.h * 0.25, p.y - 4), jag = 3;
    if (over && nTop < TOPS) {
      Row<Slab6> L = {}; Row<i32> same = {}; same.push(B.id); above(L, B, cut); cutAt(B, cut, jag); // (its own boxes above the cut, and those of the parts standing on it, each to its own top)
      Vec<i32> S = stacked(B, cut); for (int i = 0; i < S.n; i++) { House& C = *H.p[S.p[i]]; same.push(C.id); C.top = 1; unburn(C); above(L, C, cut); cutAt(C, cut, jag); C.down = C.y0 >= cut; }
      topple(B, cut, dir, L.p, L.n, same); hfree(L.p); burst(B, {p.x, cut, p.z}, dir, n, 3e7); heapOf(B.b, B.s, cut - jag * 0.6, lo(4, B.b.hw * 0.3), 1);
      light({B.b.x + jig(B.b.hl * 0.4), cut, B.b.z + jig(B.b.hw * 0.4)}, 1.4, 120); say(1, {B.b.x, cut, B.b.z}, 0, B.y1 - cut, B.id); return;
    }
    const double from = lo(B.cut, B.y1), T = lo(8, hi(1.5, sq(hi(0, from - cut) / G_) * 1.6)); if (!B.a.on) falling.push(B.id);
    B.a = {1, 0, 0, heapOf(B.b, B.s, cut - jag * 0.6, lo(5, B.b.hw * 0.35), 0.02), from, cut, T, 0, 0, 0, B.y0, jag, dir}; follow(B); say(1, {B.b.x, cut, B.b.z}, 0, from - cut, B.id);
  }
  // the rest of the same building above y: New York's towers are several parts, standing on each other (and masts, no building of their own: only lowered)
  Vec<i32> stacked(const House& B, double y) {
    Vec<i32> S; const Block o = B.b; int n; Near* N = around(o.x, o.z, hyp2(o.hl, o.hw) + 2, n); Row<i32> ids = {}; if (N) for (int i = 0; i < n; i++) {
      const Near& e = N[i]; if (e.id == B.id || e.y + e.h < y + 1 || (!in(o, e.b.x, e.b.z, 1) && !in(e.b, o.x, o.z, 1))) continue; if (!((int)e.kind & 1)) { if ((int)e.kind & 2) m_wreck(ASK_LOWER, i, y, 0, 0); continue; }
      const int id = (int)m_wreck(ASK_ROW, i, 0, 0, 0); if (id < 0 || id == B.id) continue; const House& C = *H.p[id]; if (!C.a.on && !C.down && C.cut > y + 1) ids.push(id); }
    hfree(N); for (int i = 0; i < ids.n; i++) S.push(ids.p[i]); hfree(ids.p); return S;
  }
  // ...which comes down with it, as fast
  void follow(House& B) { const Fall a = B.a; Vec<i32> S = stacked(B, a.to); for (int i = 0; i < S.n; i++) { House& C = *H.p[S.p[i]]; C.top = 1; unburn(C); falling.push(C.id); C.a = {1, 0, 1, -1, lo(C.cut, C.y1), hi(a.to, C.y0) - (C.y0 >= a.to - 1 ? 3 : 0), a.T, 0, 0, 0, B.y0, a.full ? 2 : a.jag, a.dir}; } }
  void lower(House& B, double dt) {
    Fall& a = B.a; const Block& o = B.b; const Skin& L = B.s; a.t += dt; const double k = lo(1, a.t / a.T), y = a.from - (a.from - a.to) * k * k; cutAt(B, y, a.jag); if (a.heap >= 0) grow(a.heap, 0.02 + 0.98 * lo(1, k * 1.15)); // (faster and faster)
    // chunks off the falling edge, dust out of each floor as it goes, a cloud rolling along the street; many coming down at once share it
    const double big = lo(1, sq(B.V) / 300) * (a.quiet ? 0.4 : 1), per = hi(o.hl, o.hw), share = lo(1, 2.5 / falling.n) * (a.quiet ? 0.3 : 1); const V3 c = dustOf(L);
    for (a.acc += dt * (14 + 70 * big) * chunk.cap / 480 * share; a.acc >= 1; a.acc--) {
      const double s = rnd() * 4, t = (s - fl(s)) * 2 - 1; const int side = (int)s; const double u = (side == 0 || side == 2 ? t : side == 1 ? 1 : -1) * o.hl, w = (side == 0 ? 1 : side == 2 ? -1 : t) * o.hw, x = o.x + u * o.ux - w * o.uz, z = o.z + u * o.uz + w * o.ux, nx = (x - o.x) / per, nz = (z - o.z) / per, sz = 0.6 + rnd() * (1.6 + 3 * big);
      chunkOf(L, 0.25, {x, y - rnd() * 3, z}, {nx * (2 + rnd() * 6) + a.dir.x * 2, -rnd() * 4, nz * (2 + rnd() * 6) + a.dir.z * 2}, {sz, sz * (0.4 + rnd() * 0.5), sz * (0.6 + rnd() * 0.5)}, 3);
      if (L.glass && rnd() < 0.8) piece(shard, {x, y, z}, {nx * 6 + jig(3), rnd() * 2, nz * 6 + jig(3)}, {0.3 + rnd() * 0.5, 0.3 + rnd() * 0.5, 1}, 0, pane(L), 9);
    }
    for (a.dacc += dt * (8 + 55 * big) * dust * share; a.dacc >= 1; a.dacc--) {
      const double g = rnd() * 6.28, cs = fcos(g), sn = fsin(g), r = per * (0.7 + rnd() * 0.5), x = o.x + cs * r, z = o.z + sn * r;
      if (rnd() < 0.45) fx->smoke.add(x, y - rnd() * 4, z, cs * (3 + rnd() * 5), 1 + rnd() * 2, sn * (3 + rnd() * 5), 4 + rnd() * 3 + 6 * big, 2 + 4 * big, 7 + 26 * big, c.x, c.y, c.z, 0.75, 0.7, -0.08);
      else { const double sp = 5 + rnd() * (8 + 12 * big); fx->smoke.add(x, (a.full ? a.base : ground(x, z)) + 1 + rnd() * 3, z, cs * sp, 0.5 + rnd() * 3, sn * sp, 5 + rnd() * 4 + 8 * big, 3 + 5 * big, 9 + 34 * big, c.x, c.y, c.z, 0.8, 0.55, -0.1); }
    }
    if (k >= 1) settle(B);
  }
  void settle(House& B) {
    const Fall a = B.a; const Block& o = B.b; B.a.on = 0; for (int i = 0; i < falling.n; i++) if (falling.p[i] == B.id) { falling.cut(i); break; } if (a.heap < 0) { B.down = B.y0 >= a.to - 1; return; } // (a part that stood on another: gone with it)
    grow(a.heap, 1); pile(B, heap[a.heap]); const double g = ground(o.x, o.z), r = hi(o.hl, o.hw); scorch(o.x, g, o.z, r * 1.5 + 4); const int nf = a.full ? 1 + (B.V > 4000) + (B.V > 30000) : 1;
    for (int k = 0; k < nf; k++) light({o.x + jig(o.hl * 0.6), a.full ? B.rubble : a.to, o.z + jig(o.hw * 0.6)}, 0.8 + rnd() * 0.8, 70);
    if (a.full) { B.down = 1; m_wreck(ASK_TOP, B.id, B.rubble, 0, 0); } else scorch(o.x, g, o.z, r + 6); say(2, {o.x, a.to, o.z}, 0, B.h, B.id);
  }

  // ---- a toppling top: the boxes above the cut, one rigid thing, in its own frame (x along the building, y up from its middle); drawn as one mesh, and what a plane meets
  struct Slab6 { Block b; double y0, y1; };
  static void above(Row<Slab6>& L, const House& B, double y) { const double y0 = hi(y, B.y0); if (!B.np) L.push({B.b, y0, B.y1}); else for (int i = 0; i < B.np; i++) L.push({B.part[i], y0, B.y1}); }
  void topple(House& B, double cut, V3 dir, const Slab6* L, int n, Row<i32>& same) {
    const double ux = B.b.ux, uz = B.b.uz; double u0 = INF, u1 = -INF, v0 = INF, v1 = -INF, high = -INF; int m = 0;
    for (int i = 0; i < n; i++) { const Block& b = L[i].b; high = hi(high, L[i].y1); m += L[i].y1 - L[i].y0 > 0.5; const double c = b.x * ux + b.z * uz, d = -b.x * uz + b.z * ux, ca = ab(b.ux * ux + b.uz * uz), sa = ab(-b.ux * uz + b.uz * ux), ru = ca * b.hl + sa * b.hw, rv = sa * b.hl + ca * b.hw; u0 = lo(u0, c - ru); u1 = hi(u1, c + ru); v0 = lo(v0, d - rv); v1 = hi(v1, d + rv); }
    const double HH = high - cut; if (HH < 3 || !m) { hfree(same.p); return; } Top& P = top[nTop++]; memset(&P, 0, sizeof P); P.uid = ++uid; P.id = B.id; P.H = HH; P.hx = (u1 - u0) / 2; P.hz = (v1 - v0) / 2; P.hit = same; P.nb = m; P.b = (Slab3*)halloc(m * sizeof(Slab3));
    const double um = (u0 + u1) / 2, vm = (v0 + v1) / 2; P.at = P.c0 = {um * ux - vm * uz, cut + HH / 2, um * uz + vm * ux}; P.q = P.q0 = turnAbout({0, 1, 0}, jatan2(-uz, ux)); V3 d = unitOr({dir.x, 0, dir.z}, {1, 0, 0}); const double du = d.x * ux + d.z * uz, dv = -d.x * uz + d.z * ux; double reach = 0; m = 0;
    for (int i = 0; i < n; i++) { const Slab6& s = L[i]; if (!(s.y1 - s.y0 > 0.5)) continue; const double dx = s.b.x - P.at.x, dz = s.b.z - P.at.z; const Slab3 q = {dx * ux + dz * uz, (s.y0 + s.y1) / 2 - P.at.y, -dx * uz + dz * ux, s.b.ux * ux + s.b.uz * uz, -s.b.ux * uz + s.b.uz * ux, s.b.hl, (s.y1 - s.y0) / 2, s.b.hw}; P.b[m++] = q;
      reach = hi(reach, q.x * du + q.z * dv + ab(du * q.cu + dv * q.cv) * q.hl + ab(-du * q.cv + dv * q.cu) * q.hw); P.vol += 8 * q.hl * q.hh * q.hw; P.rad = hi(P.rad, hyp3(q.x, q.y, q.z) + hyp3(q.hl, q.hh, q.hw)); }
    P.pivot = V3{P.at.x, cut, P.at.z} + d * (reach * 0.8); P.axis = unitOr(cross({0, 1, 0}, d), {1, 0, 0}); P.om = 0.15; P.mass = P.vol * 220; P.release = 0.35 + rnd() * 0.25; // (it turns on the bottom edge it falls towards)
    // what lands first: the corner furthest out along each of 48 ways, each once, however many boxes there are
    i32 kept[48]; for (int i = 0; i < 48; i++) { const double y = 1 - (2 * i + 1) / 48.0, r = sq(1 - y * y), t = i * 2.39996; const V3 w = {fcos(t) * r, y, fsin(t) * r}; int bi = 0; double bd = -INF; for (int k = 0; k < P.nb * 8; k++) { const double e = dot(corner(P, k), w); if (e > bd) { bd = e; bi = k; } } int had = 0; for (int k = 0; k < P.nc; k++) had |= kept[k] == bi; if (!had) { kept[P.nc] = bi; P.c[P.nc++] = corner(P, bi); } }
    changed = 1;
  }
  static V3 corner(const Top& P, int k) { const Slab3& b = P.b[k >> 3]; const double a = k & 1 ? b.hl : -b.hl, c = k & 4 ? b.hw : -b.hw; return {b.x + a * b.cu - c * b.cv, b.y + (k & 2 ? b.hh : -b.hh), b.z + a * b.cv + c * b.cu}; }
  static V3 inside(const Top& P) { const Slab3& b = P.b[(int)(rnd() * P.nb)]; const double a = jig(b.hl), c = jig(b.hw); return P.at + rot({b.x + a * b.cu - c * b.cv, b.y + jig(b.hh), b.z + a * b.cv + c * b.cu}, P.q); }
  bool topHit(V3 p) const {
    for (int k = 0; k < nTop; k++) { const Top& P = top[k]; const V3 d = p - P.at; if (dot(d, d) > P.rad * P.rad) continue; const V3 l = rot(d, {-P.q.x, -P.q.y, -P.q.z, P.q.w});
      for (int i = 0; i < P.nb; i++) { const Slab3& b = P.b[i]; const double x = l.x - b.x, z = l.z - b.z; if (ab(l.y - b.y) < b.hh && ab(x * b.cu + z * b.cv) < b.hl && ab(-x * b.cv + z * b.cu) < b.hw) return true; } } return false;
  }
  static bool met(const Top& P, int id) { for (int i = 0; i < P.hit.n; i++) if (P.hit.p[i] == id) return true; return false; }
  // -> it has landed
  bool tumble(Top& P, double dt) {
    P.t += dt; if (P.phase == 0) { P.om += 1.6 * G_ / hi(6, P.H) * fsin(P.th + 0.25) * dt; P.th += P.om * dt; const Qt q = turnAbout(P.axis, P.th); P.at = rot(P.c0 - P.pivot, q) + P.pivot; P.q = mul(q, P.q0); if (P.th > P.release) { P.phase = 1; P.w = P.axis * (P.om * 0.8); P.v = cross(P.w, P.at - P.pivot); } } // (off the edge: free, keeping its spin)
    else { P.v.y -= G_ * dt; P.at = P.at + P.v * dt; const double l = len(P.w); if (l > 1e-4) P.q = unit(mul(turnAbout(P.w * (1 / l), l * dt), P.q)); }
    double low = INF; V3 at = P.at; for (int k = 0; k < P.nc; k++) {
      const V3 p = P.at + rot(P.c[k], P.q); const double d = p.y - hi(ground(p.x, p.z), sea()); if (d < low) { low = d; at = p; } if (P.phase == 0 || k & 1) continue; const int id = (int)m_wreck(ASK_HIT, 0, p.x, p.y, p.z); if (id < 0 || met(P, id)) continue;
      P.hit.push(id); House& B = *H.p[id]; const double v = len(P.v); blow(B, lo(0.5 * P.mass * v * v * 0.4, B.hp * 1.5), p, unitOr(P.v, {0, -1, 0}), facing(B, p), true); }
    if (!((P.phase == 1 && low < 0.3) || P.t > 14)) return false; shatter(P, at); return true;
  }
  void shatter(Top& P, V3 at) {
    const House& B = *H.p[P.id]; const Skin& L = B.s; const double big = lo(1, sq(P.vol) / 250); const int n = (int)jround(chunk.cap * (0.25 + 0.35 * big));
    for (int i = 0; i < n; i++) { V3 p = inside(P); p.y = hi(p.y, at.y + 0.5); const double s = 0.8 + rnd() * (1.5 + 3 * big); chunkOf(L, 0.2, p, {P.v.x * 0.3 + jig(8), rnd() * 9, P.v.z * 0.3 + jig(8)}, {s, s * (0.4 + rnd() * 0.5), s * (0.6 + rnd() * 0.5)}, 4); }
    if (L.glass) for (int i = 0; i < shard.cap * 0.4; i++) piece(shard, inside(P), {jig(12), rnd() * 8, jig(12)}, {0.3 + rnd() * 0.6, 0.3 + rnd() * 0.6, 1}, 0, pane(L), 10);
    const V3 c = dustOf(L); const double g = ground(at.x, at.z); for (int i = 0; i < (60 + 120 * big) * dust; i++) { const double a = rnd() * 6.28, sp = 4 + rnd() * (10 + 16 * big), cs = fcos(a), sn = fsin(a); fx->smoke.add(at.x + cs * 4, g + 1 + rnd() * 6, at.z + sn * 4, cs * sp, 1 + rnd() * 5, sn * sp, 8 + rnd() * 8, 5 + 4 * big, 20 + 30 * big, c.x, c.y, c.z, 0.8, 0.5, -0.1); }
    const Block f = {at.x, at.z, B.b.ux, B.b.uz, hi(P.hx, P.H * 0.35), hi(P.hz, P.H * 0.2)}; const double h = lo(8, 1.5 + P.H * 0.06); heapOf(f, L, g, h, 1); scorch(at.x, g, at.z, hi(f.hl, f.hw) + 5); light({at.x, g + h * 0.6, at.z}, 1.2, 90); say(0, at, 1, P.H, P.id); say(2, at, 0, P.H, P.id);
    const V3 q = {at.x, g + 3, at.z}; const int id = (int)m_wreck(ASK_HIT, 0, q.x, q.y, q.z); if (id >= 0 && !met(P, id)) blow(*H.p[id], H.p[id]->hp * 1.2, q, {0, -1, 0}, {0, 1, 0}, true); // (flattens what it lands on)
  }

  // ---- a frame (x, z: the camera)
  void frame(double dt, double x, double z) {
    if (!fx) return; time += dt; areset();
    for (int i = nLater - 1; i >= 0; i--) if (time >= later[i].t) { const Later L = later[i]; later[i] = later[--nLater]; House& B = *H.p[L.id]; blow(B, lo(L.E, B.hp * 2), L.p, L.dir, facing(B, L.p), true); }
    for (int i = falling.n - 1; i >= 0; i--) if (i < falling.n) { areset(); lower(*H.p[falling.p[i]], dt); }
    for (int i = nTop - 1; i >= 0; i--) { areset(); if (tumble(top[i], dt)) { drop(top[i]); top[i] = top[--nTop]; } if (nTop) changed = 1; }
    step(chunk, dt, false); step(shard, dt, true); burnOn(dt, x, z);
  }
  // the nearest few burn, then smoulder
  void burnOn(double dt, double x, double z) {
    double near[16]; const int most = maxFire < 16 ? maxFire : 16; int m = 0; for (int i = 0; i < nFire;) { Blaze& f = fire[i]; f.t += dt; if (f.t >= f.life + f.smoke) { f = fire[--nFire]; continue; } const double d = (f.x - x) * (f.x - x) + (f.z - z) * (f.z - z); i++; if (m == most && d >= near[m - 1]) continue; int j = m < most ? m++ : m - 1; while (j > 0 && near[j - 1] > d) { near[j] = near[j - 1]; j--; } near[j] = d; }
    const double reach = m ? lo(near[m - 1], 4000.0 * 4000.0) : -1; int k = 0; for (int i = 0; i < nFire && k < most; i++) { const Blaze& f = fire[i]; if ((f.x - x) * (f.x - x) + (f.z - z) * (f.z - z) > reach) continue; k++; const V3 p = {f.x + jig(1.5), f.y, f.z + jig(1.5)};
      if (f.t < f.life) { if (rnd() < 0.7) fx->burn(p, f.k * (f.t < f.life - 10 ? 1 : (f.life - f.t) / 10)); }
      else if (rnd() < dt * 6) { const double g = 0.18 + rnd() * 0.1; fx->smoke.add(p.x, p.y + 1, p.z, jig(0.6), 2.5 + rnd() * 2, jig(0.6), 10, 2, 14, g, g, g, 0.45 * (1 - (f.t - f.life) / f.smoke), 0.3, -0.3); } }
  }

  // ---- what is drawn: the renderer's records, all of them again when anything moved (a few hundred)
  static void place(Out& o, V3 p, Qt q, V3 s, V3 c) { const V3 X = rot({s.x, 0, 0}, q), Y = rot({0, s.y, 0}, q), Z = rot({0, 0, s.z}, q); const float m[12] = {(float)X.x, (float)Y.x, (float)Z.x, (float)p.x, (float)X.y, (float)Y.y, (float)Z.y, (float)p.y, (float)X.z, (float)Y.z, (float)Z.z, (float)p.z}; Street::put(o, m, (float)c.x, (float)c.y, (float)c.z); }
  static V3 by(V3 a, const float* k, double s) { return {a.x * k[0] * s, a.y * k[1] * s, a.z * k[2] * s}; }
  void draw() {
    if (!changed) return; changed = 0; for (Out& o : out) Street::open(o);
    // (look, 8 numbers a facade cell: its wall's colour, how much of a wall face and of a window face is glass, its colour from afar. A chunk of a cell with a window: its walls matt, its window face glossy)
    static const float NONE[8] = {0.75f, 0.75f, 0.75f, 0, 0, 0.75f, 0.75f, 0.75f}; static const V3 GLASS = {0.017, 0.028, 0.054};
    for (int k = 0; k < chunk.used; k++) { const Shed& b = chunk.p[k]; if (!b.st) continue; const float* L = b.cell < nCell ? look + b.cell * 8 : NONE; const double j = 0.86 + 0.24 * b.shade / 255; const V3 wall = by(b.c, L, j), face = mix3(wall, GLASS * j, L[3]); if (L[4] < 0.25f) { place(out[R_WALL], b.p, b.q, b.s, face); continue; } place(out[R_SIDE], b.p, b.q, b.s, face); place(out[R_PANE], b.p, b.q, b.s, mix3(wall, GLASS * j, L[4])); }
    for (int k = 0; k < shard.used; k++) { const Shed& b = shard.p[k]; if (b.st) place(out[R_SHARD], b.p, b.q, b.s, b.c); }
    for (const Heap& m : heap) if (m.on) { const float* L = m.cell < nCell ? look + m.cell * 8 : NONE; const double w = 0.7 + 0.3 * m.e; place(out[R_HEAP], {m.x, m.y, m.z}, turnAbout({0, 1, 0}, m.yaw), {m.sx * w, m.h * m.e, m.sz * w}, by(m.c, L + 5, 1)); }
    for (const Mark& m : mark) if (m.r > 0) place(out[R_MARK], {m.x, m.y, m.z}, turnAbout({0, 1, 0}, m.yaw), {m.r * 2, 1, m.r * 2}, {1, 1, 1});
    for (Out& o : out) Street::shut(o);
  }
  int hollows() { if (!hChanged) return hver; hChanged = 0; hver++; nHollow = 0; for (const Hollow& h : hollow) { if (h.of < 0) continue; const double r = h.r, v[20] = {r, 0, 0, h.x, 0, r, 0, h.y, 0, 0, r, h.z, h.b.x, h.b.z, h.b.ux, h.b.uz, h.b.hl, h.b.hw, h.y0, h.y1}; for (int k = 0; k < 20; k++) hrec[nHollow * 20 + k] = (float)v[k]; nHollow++; } return hver; }
  // where a falling top is: 16 numbers, columns
  static void stands(const Top& P, float* m) { const V3 a[4] = {rot({1, 0, 0}, P.q), rot({0, 1, 0}, P.q), rot({0, 0, 1}, P.q), P.at}; for (int c = 0; c < 4; c++) { m[c * 4] = (float)a[c].x; m[c * 4 + 1] = (float)a[c].y; m[c * 4 + 2] = (float)a[c].z; m[c * 4 + 3] = c == 3; } }
};
// n: chunks, shards, mounds, fires; the facade cells of slate, concrete, gravel, cobbles, seamed metal, asphalt
EX(wrNew) Wreck* wrNew(const i32* n, double dust) {
  Wreck* K = (Wreck*)halloc(sizeof(Wreck)); memset(K, 0, sizeof *K); K->chunk.cap = n[0]; K->chunk.p = (Shed*)halloc(n[0] * sizeof(Shed)); K->shard.cap = n[1]; K->shard.p = (Shed*)halloc(n[1] * sizeof(Shed)); K->capH = n[2] < HEAPS ? n[2] : HEAPS; K->maxFire = n[3]; K->slate = n[4]; K->concrete = n[5]; K->gravel = n[6]; K->cobble = n[7]; K->seam = n[8]; K->asphalt = n[9]; K->dust = dust;
  K->out[R_WALL].r = K->out[R_SIDE].r = K->out[R_PANE].r = K->out[R_SHARD].r = 8; K->out[R_HEAP].r = K->out[R_MARK].r = 90; K->clear(); return K;
}
EX(wrEnd) void wrEnd(Wreck* K) { K->clear(); hfree(K->H.p); hfree(K->falling.p); hfree(K->chunk.p); hfree(K->shard.p); hfree(K->look); for (Out& o : K->out) hfree(o.R); hfree(K); }
EX(wrClear) void wrClear(Wreck* K) { K->clear(); }
EX(wrFx) void wrFx(Wreck* K, Fx* F) { K->fx = F; }
EX(wrLooks) void wrLooks(Wreck* K, float* L, int n) { hfree(K->look); K->look = L; K->nCell = n; K->changed = 1; } // (L: ours from here)
// a building touched for the first time -> its number. d: its box (6), foot, height, wall's and roof's colour; n: cell, glass, K_*, a round one (its box a guess), how many boxes of its own (P)
EX(wrAdd) int wrAdd(Wreck* K, const double* d, const i32* n, const Block* P) {
  House* B = (House*)halloc(sizeof(House)); memset(B, 0, sizeof *B); memcpy(&B->b, d, sizeof(Block)); B->id = K->H.n; B->y0 = B->rubble = d[6]; B->y1 = d[6] + d[7]; B->h = hi(2, d[7]); B->s = {n[0], n[1], {d[8], d[9], d[10]}, {d[11], d[12], d[13]}}; B->kind = n[2]; B->cut = 1e9; B->give = 1; B->born = K->time; B->lastHit = -1e9;
  double A = 4 * B->b.hl * B->b.hw; if (n[4]) { B->np = n[4]; B->part = (Block*)halloc(n[4] * sizeof(Block)); memcpy(B->part, P, n[4] * sizeof(Block)); double a = 0; for (int i = 0; i < n[4]; i++) a += 4 * P[i].hl * P[i].hw; A = lo(A, a); } B->V = hi(30, A * B->h * (n[3] ? 0.8 : 1)); B->hp = B->V * K_BLD; K->H.push(B); return B->id;
}
// it came back with boxes of its own (P); its foot moved by dy
EX(wrParts) void wrParts(Wreck* K, int id, const Block* P, int n) { House& B = *K->H.p[id]; hfree(B.part); B.np = n; B.part = (Block*)halloc(n * sizeof(Block)); memcpy(B.part, P, n * sizeof(Block)); }
EX(wrShift) void wrShift(Wreck* K, int id, double dy) { House& B = *K->H.p[id]; B.y0 += dy; B.y1 += dy; B.rubble += dy; if (B.cut < 1e8) { B.cut += dy; if (B.slot) { K->D[B.slot * DROW] += (float)dy; K->dChanged = 1; } } }
// how high it stands now (NaN: as it was built); O: its foot, energy to bring it down, cut, slot, whether it is down, falling, how many holes, its top as built
EX(wrTop) double wrTop(Wreck* K, int id) { const House& B = *K->H.p[id]; O[0] = B.y0; O[1] = B.hp; O[2] = B.cut; O[3] = B.slot; O[4] = B.down; O[5] = B.a.on; O[6] = B.nh; O[7] = B.y1; return B.cut < 1e8 ? hi(B.cut - 1, B.rubble) : 0.0 / 0.0; }
EX(wrOpen) int wrOpen(Wreck* K, int id, double x, double y, double z) { return Wreck::open(*K->H.p[id], {x, y, z}); }
EX(wrTopHit) int wrTopHit(Wreck* K, double x, double y, double z) { return K->topHit({x, y, z}); }
// d: the part's place, how the vehicle goes, where its middle is, its size, its mass, the part's
EX(wrImpact) double wrImpact(Wreck* K, int id, const double* d, int light, int by) { const double v[12] = {d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8], d[9], d[10], d[11]}; areset(); return K->impact(*K->H.p[id], {v[0], v[1], v[2]}, {v[3], v[4], v[5]}, {v[6], v[7], v[8]}, v[9], v[10], v[11], light, by); }
EX(wrBlow) double wrBlow(Wreck* K, int id, double E, double x, double y, double z, double dx, double dy, double dz) { areset(); House& B = *K->H.p[id]; const V3 p = {x, y, z}; return K->blow(B, E, p, Wreck::unitOr({dx, dy, dz}, {0, -1, 0}), Wreck::facing(B, p), false); }
// tests: a building cut down to y at once; its top off at height y (over: toppling), falling along dx, dz
EX(wrCut) void wrCut(Wreck* K, int id, double y, double jag) { areset(); K->cutAt(*K->H.p[id], y, jag); }
EX(wrBehead) void wrBehead(Wreck* K, int id, double x, double y, double z, double dx, double dz, int over) { areset(); K->behead(*K->H.p[id], {x, y, z}, {dx, 0, dz}, {-dx, 0, -dz}, over); }
EX(wrBit) void wrBit(Wreck* K, int glass, double x, double y, double z, double s, int cell, double r, double g, double b) { K->piece(glass ? K->shard : K->chunk, {x, y, z}, {jig(2), 3, jig(2)}, {s, s * 0.7, s}, cell, {r, g, b}, 4); }
EX(wrStep) void wrStep(Wreck* K, double dt, double x, double z) { K->frame(dt, x, z); }
// what is to be told: O: notes (where, how many), D (where, whether it changed), tops falling
EX(wrSay) void wrSay(Wreck* K) { O[0] = (double)(uptr)K->note; O[1] = K->nNote; O[2] = (double)(uptr)K->D; O[3] = K->dChanged; O[4] = K->nTop; K->nNote = 0; K->dChanged = 0; }
EX(wrCount) void wrCount(Wreck* K) { int s = 0, h = 0, c = 0, g = 0, m = 0, q = 0; for (int k = 0; k < K->H.n; k++) s += K->H.p[k]->slot != 0; for (Heap& e : K->heap) h += e.on; for (int k = 0; k < K->chunk.used; k++) c += K->chunk.p[k].st != 0; for (int k = 0; k < K->shard.used; k++) g += K->shard.p[k].st != 0; for (Mark& e : K->mark) m += e.r > 0; for (Hollow& e : K->hollow) q += e.of >= 0;
  O[0] = K->H.n; O[1] = s; O[2] = c; O[3] = K->falling.n; O[4] = K->nTop; O[5] = K->nFire; O[6] = h; O[7] = g; O[8] = m; O[9] = q; O[10] = K->nFree; O[11] = K->nLater; }
EX(wrDraw) Out* wrDraw(Wreck* K) { K->draw(); return K->out; } // (tests: what things.h draws of it)
EX(wrHollows) int wrHollows(Wreck* K) { const int c = K->hollows(); O[0] = (double)(uptr)K->hrec; O[1] = K->nHollow; return c; }
// a falling top: O: its name (each its own), its building, its boxes (where, how many), those it has met (where, how many), then where it is (m: 16 numbers, columns)
EX(wrPiece) void wrPiece(Wreck* K, int k, float* m) { const Top& P = K->top[k]; O[0] = P.uid; O[1] = P.id; O[2] = (double)(uptr)P.b; O[3] = P.nb; O[4] = (double)(uptr)P.hit.p; O[5] = P.hit.n; if (m) Wreck::stands(P, m); }
}

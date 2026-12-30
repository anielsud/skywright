// The far city (src/farCity.js): which of its meshes draw what from where the camera is, which is made next, and the meshes
// themselves, whole in one go in the render core's own layout. A tile's boxes (its buildings, lowest class first: a tile draws one
// range of them); a group of 2 x 2 tiles' relief at up to five levels, with the tall buildings its level leaves out as boxes (rest); a
// block of 4 x 4 groups' relief in one mesh, while two or more of them draw theirs. A mesh stands in for another only once it is in
// the render core (in).
#pragma once
#include "mem.h"
#include "fmath.h"
#include "world.h"
#include "row.h"
namespace game {
enum { HZ_LV = 5, HZ_BW = 10, HZ_BOX_I = 30, HZ_NOT = -1, HZ_NONE = -2, HZ_PIECE = 480 }; // (words and indices a box; a mesh not made, none to make; triangles a cull piece)
enum { JOB_NONE = 0, JOB_BOXES = 1, JOB_RELIEF = 2, JOB_REST = 3, JOB_BLOCK = 4 };
static const double HZ_Q = 8, HZ_RES[HZ_LV] = {31.25, 62.5, 62.5, 31.25, 62.5}, HZ_AHEAD = 1500, HZ_FREE = 3000, HZ_MOVE = 20, HZ_LATER = 1e5; // (farCity.js FAR_CITY; boxes made within reliefD + AHEAD, freed past + FREE; a block after every group's own)
static const int HZ_C[HZ_LV] = {1, 1, 4, 2, 3}, HZ_FINE[2] = {0, 3}, HZ_COARSE[3] = {1, 4, 2}; // (the classes below C are in a level's relief)
struct HzMesh { u8 used, vis, in, was; i32 a, n, wa, wn, fo[6]; }; // (a, n: the indices drawn; w-: as last told; fo: a relief's index blocks: -x, -z, tops, +x, +z)
struct HzTile { i32 o, n[5], g, r, m; double cx, cz; }; // (o: its words; n: its boxes by class; g: its tall group; r: its relief group; m: its mesh)
struct HzRest { i32 g, m, upTo[6]; };
struct HzGroup { i32 gi, gj, rg[HZ_LV][3], m[HZ_LV], t[4], nt, nr, lv, nc, cg[4], cc[4]; HzRest rest[4]; double x0, z0, d; u8 has[HZ_LV], any, on; }; // (rg: words, tops, walls; cg, cc: its tall groups and the class each draws from, while on)
struct HzBlock { i32 r[16], nr, m, sig[16], ns; double x0, z0; };
struct HzOut { i32 slot, nv, ni, wide; uptr P, Cl, Rf, I, run; i32 nrun; double x, z, box[6]; };
struct Horizon {
  double reliefD, midD, tile, gs, x0, z0, ax, az; int nT, nR, nB, nG, look, tops, walls, boxes; // (look: something changed since the last pass)
  HzTile* T; HzGroup* R; HzBlock* B; u8 *low, *from; Row<HzMesh> me; Row<i32> told, gone, span; HzOut out; i16* W;
  struct { int kind, r, k, n, set[16]; double d; } J;
  int mesh() { for (int i = 0; i < me.n; i++) if (!me.p[i].used) { memset(&me.p[i], 0, sizeof(HzMesh)); me.p[i].used = 1; return i; } HzMesh z; memset(&z, 0, sizeof z); z.used = 1; me.push(z); return me.n - 1; }
  void drop(i32& m) { if (m >= 0) { me.p[m].used = 2; me.p[m].vis = 0; gone.push(m); } m = HZ_NOT; }
  bool in(int m) const { return m == HZ_NONE || (m >= 0 && me.p[m].in); }
  void ask(double d, int kind, int r, int k) { if (d < J.d) { J.d = d; J.kind = kind; J.r = r; J.k = k; } }
  static double away(double X, double Z, double x, double z, double s) { return hyp2(hi(hi(x - X, 0), X - x - s), hi(hi(z - Z, 0), Z - z - s)); }
  // a relief mesh's range: only the wall blocks that can face the camera (its square: x, z, side s)
  void facing(int i, double X, double Z, double x, double z, double s) { HzMesh& m = me.p[i]; const int a = X < x + s ? m.fo[0] : Z < z + s ? m.fo[1] : m.fo[2], b = Z > z ? m.fo[5] : X > x ? m.fo[4] : m.fo[3]; m.a = a; m.n = b - a; }
  void pass(double X, double Z) {
    J.kind = JOB_NONE; J.d = 1e300;
    for (int q = 0; q < nR; q++) {
      HzGroup& g = R[q]; const double d = g.d = away(X, Z, g.x0, g.z0, gs); bool ok = d > reliefD && g.any; int cg[4], cc[4], nc = 0;
      if (ok) for (int i = 0; i < g.nt; i++) { const HzTile& t = T[g.t[i]]; if (low[g.t[i]]) { ok = false; break; } if (!(t.n[1] + t.n[2] + t.n[3] + t.n[4])) continue; int k = 0; while (k < nc && cg[k] != t.g) k++; if (k == nc) { cg[nc] = t.g; cc[nc++] = from[t.g]; } }
      int cap = nc ? 9 : 1; for (int k = 0; k < nc; k++) if (cc[k] < cap) cap = cc[k];
      // (the level: fine or coarse by distance, with the most classes below what the tall groups here draw: those are then not boxes too)
      const bool far = d > midD; const int *want = far ? HZ_COARSE : HZ_FINE, nw = far ? 3 : 2, *other = far ? HZ_FINE : HZ_COARSE, no = far ? 2 : 3;
      int lv = -1; for (int i = 0; i < nw + no; i++) { if (i == nw && lv >= 0) break; const int l = i < nw ? want[i] : other[i - nw]; if (g.has[l] && HZ_C[l] <= cap && (lv < 0 || HZ_C[l] > HZ_C[lv])) lv = l; } if (lv < 0) lv = want[0]; // (none of this fineness: the other's)
      if (ok && g.m[lv] == HZ_NOT) ask(d, JOB_RELIEF, q, lv);
      bool rests = true; if (ok) for (int k = 0; k < nc; k++) { int i = 0; while (i < g.nr && g.rest[i].g != cg[k]) i++; if (i == g.nr) { ask(d, JOB_REST, q, cg[k]); rests = false; } else if (!in(g.rest[i].m)) rests = false; }
      int has = rests && g.m[lv] >= 0 && in(g.m[lv]) ? lv : -1; // (another level while this one's not in: this fineness first, the most classes)
      if (has < 0 && rests) for (int i = 0; i < nw + no; i++) { const int l = i < nw ? want[i] : other[i - nw]; if (g.m[l] >= 0 && in(g.m[l]) && HZ_C[l] <= cap && (has < 0 || HZ_C[l] > HZ_C[has])) has = l; }
      const bool give = !ok; // (its tiles' boxes are to take its place)
      if (g.on && !(ok && has >= 0)) { // (what it draws stays till what takes its place is in: another level, or its tiles' boxes; at once if that is nothing: no low buildings here, and its tall group draws all the others)
        bool w = ok && !(rests && g.m[lv] == HZ_NONE); if (!ok) for (int i = 0; i < g.nt; i++) { const int m = T[g.t[i]].m; if (m < 0) ask(-1, JOB_BOXES, g.t[i], 0); if (m < 0 || !in(m)) w = true; }
        if (w) { ok = true; has = g.lv; nc = g.nc; for (int k = 0; k < nc; k++) { cg[k] = g.cg[k]; cc[k] = g.cc[k]; } }
      }
      g.on = ok && has >= 0; if (g.on) { g.nc = nc; for (int k = 0; k < nc; k++) { g.cg[k] = cg[k]; g.cc[k] = cc[k]; } g.lv = has; }
      for (int l = 0; l < HZ_LV; l++) if (g.m[l] >= 0) { HzMesh& m = me.p[g.m[l]]; m.vis = g.on && l == has; if (m.vis) facing(g.m[l], X, Z, g.x0, g.z0, gs); }
      for (int i = 0; i < g.nr; i++) { const HzRest& x = g.rest[i]; if (x.m < 0) continue; int c = 1; for (int k = 0; k < g.nc; k++) if (g.cg[k] == x.g) c = g.cc[k]; const int a = g.on ? x.upTo[HZ_C[g.lv]] : 0, n = g.on ? (int)hi(0, x.upTo[c] - a) : 0; HzMesh& m = me.p[x.m]; m.a = a * HZ_BOX_I; m.n = n * HZ_BOX_I; m.vis = n > 0; } // (what its tall group doesn't draw)
      if (d > midD + HZ_FREE) for (int l : HZ_FINE) if (g.m[l] >= 0 && l != lv && !(g.on && l == has)) drop(g.m[l]); // (the coarse levels kept)
      if (!g.on && d < reliefD + HZ_AHEAD) for (int i = 0; i < g.nt; i++) { const HzTile& t = T[g.t[i]]; if (t.m < 0) ask(away(X, Z, t.cx - tile / 2, t.cz - tile / 2, tile), JOB_BOXES, g.t[i], 0); }
      if (g.on && !give && d > reliefD + HZ_FREE) for (int i = 0; i < g.nt; i++) if (T[g.t[i]].m >= 0) drop(T[g.t[i]].m);
    }
    for (int q = 0; q < nB; q++) {
      HzBlock& b = B[q]; i32 sig[16]; int n = 0; double dn = 1e300; for (int i = 0; i < b.nr; i++) { const HzGroup& g = R[b.r[i]]; if (g.on && g.m[g.lv] >= 0 && me.p[g.m[g.lv]].vis) { sig[n++] = b.r[i] * 8 + g.lv; dn = lo(dn, g.d); } }
      bool same = b.m >= 0 && n == b.ns; for (int i = 0; i < n && same; i++) same = sig[i] == b.sig[i];
      if (n > 1 && !same) { const double was = J.d; ask(HZ_LATER + dn, JOB_BLOCK, q, 0); if (J.d != was) { J.n = n; memcpy(J.set, sig, n * 4); } }
      const bool use = n > 1 && same && in(b.m); if (b.m >= 0) { me.p[b.m].vis = use; if (use) facing(b.m, X, Z, b.x0, b.z0, 4 * gs); }
      if (use) for (int i = 0; i < n; i++) me.p[R[sig[i] >> 3].m[sig[i] & 7]].vis = 0;
    }
    for (int q = 0; q < nT; q++) {
      const HzTile& t = T[q]; if (t.m < 0) continue; const int cap = from[t.g]; int a = low[q] ? t.n[0] : 0, b = t.n[0]; for (int c = 1; c < cap; c++) b += t.n[c]; // (cap: the class its tall group draws from: 5 none drawn, 1 all)
      if (R[t.r].on) a = b = 0; HzMesh& m = me.p[t.m]; m.a = a * HZ_BOX_I; m.n = (b - a) * HZ_BOX_I; m.vis = b > a;
    }
  }
  // the words the next mesh is made of (span: offset, how many); false: there is nothing to make there
  bool plan() {
    span.n = 0; auto add = [&](int o, int n) { if (n) { span.push(o); span.push(n); } };
    if (J.kind == JOB_BOXES) { const HzTile& t = T[J.r]; add(t.o, (t.n[0] + t.n[1] + t.n[2] + t.n[3] + t.n[4]) * HZ_BW); boxes++; }
    else if (J.kind == JOB_RELIEF) { HzGroup& g = R[J.r]; if (!g.has[J.k]) { g.m[J.k] = HZ_NONE; return false; } add(g.rg[J.k][0], g.rg[J.k][1] * 6 + g.rg[J.k][2] * 7); }
    else if (J.kind == JOB_REST) { // (a tall group's tall buildings in its tiles here, by class: 1 of every tile, then 2...)
      HzGroup& g = R[J.r]; HzRest& x = g.rest[g.nr]; memset(&x, 0, sizeof x); x.g = J.k; x.m = HZ_NONE; J.n = g.nr++;
      for (int c = 1; c <= 4; c++) { x.upTo[c + 1] = x.upTo[c]; for (int i = 0; i < g.nt; i++) { const HzTile& t = T[g.t[i]]; if (t.g != J.k) continue; int o = t.o; for (int k = 0; k < c; k++) o += t.n[k] * HZ_BW; add(o, t.n[c] * HZ_BW); x.upTo[c + 1] += t.n[c]; } }
      if (!x.upTo[5]) return false; }
    else for (int i = 0; i < J.n; i++) { const i32* rg = R[J.set[i] >> 3].rg[J.set[i] & 7]; add(rg[0], rg[1] * 6 + rg[2] * 7); }
    return true;
  }
  // a frame's look (n: how many words the next mesh takes, 0 none): told: the meshes whose drawing changed; gone: those let go
  int step(double X, double Z) {
    told.n = 0; for (int i = 0; i < me.n; i++) if (me.p[i].used == 2) me.p[i].used = 0; gone.n = 0;
    if (!look && (X - ax) * (X - ax) + (Z - az) * (Z - az) < HZ_MOVE * HZ_MOVE) return 0;
    look = 0; ax = X; az = Z; do pass(X, Z); while (J.kind && !plan()); if (J.kind) look = 1;
    for (int i = 0; i < me.n; i++) { HzMesh& m = me.p[i]; if (m.used == 1 && (m.vis != m.was || (m.vis && (m.a != m.wa || m.n != m.wn)))) { m.was = m.vis; m.wa = m.a; m.wn = m.n; told.push(i); } }
    if (!J.kind) return 0; int n = 0; for (int i = 1; i < span.n; i += 2) n += span.p[i]; areset(); W = anew<i16>(n); return n;
  }

  // ---- the meshes: positions int16 (Q a metre) x 4, the wall's and the roof's colours a byte x 4
  i16* P; u8 *Cl, *Rf; int nv, ni; u8 c5[2][32], c6[2][64]; // (c5, c6: a 5 or 6 bit colour as a wall's, a roof's)
  void colours() { static const double K[2] = {0.5, 0.45}; for (int k = 0; k < 2; k++) for (int c = 0; c < 64; c++) { c6[k][c] = (u8)lo(255, jround(c / 63.0 * K[k] * 255)); if (c < 32) c5[k][c] = (u8)lo(255, jround(c / 31.0 * K[k] * 255)); } } // (K: farcity.mjs WALL_K; the roofs' against the aerial image's: the near buildings' colours)
  u32 tint(int c, int k) const { return c5[k][(c >> 11) & 31] | (u32)c6[k][(c >> 5) & 63] << 8 | (u32)c5[k][c & 31] << 16 | 0xff000000u; }
  void put(int v, double x, double y, double z, u32 a, u32 b) { i16* p = P + v * 4; p[0] = (i16)(int)x; p[1] = (i16)(int)y; p[2] = (i16)(int)z; p[3] = 1; ((u32*)Cl)[v] = a; if (Rf != Cl) ((u32*)Rf)[v] = b; }
  // n boxes from w, their positions about (tx, tz), the mesh's about (0, 0)
  template <class X> void box(const i16* w, int n, double ox, double oz, X* I) {
    for (; n--; w += HZ_BW) {
      const double x = ox + w[0] / 8.0, z = oz + w[1] / 8.0, hw = w[2] / 8.0, hl = w[3] / 8.0, a = w[4] / 10430.0, g = w[5] / 4.0, y0 = jround((g + w[6] / 4.0) * HZ_Q), y1 = jround((g + w[7] / 4.0) * HZ_Q), ux = fcos(a), uz = fsin(a);
      const double ax = ux * hw, az = uz * hw, bx = -uz * hl, bz = ux * hl, xs[4] = {x + ax + bx, x - ax + bx, x - ax - bx, x + ax - bx}, zs[4] = {z + az + bz, z - az + bz, z - az - bz, z + az - bz}; const u32 wc = tint(w[8], 0), rc = tint(w[9], 1);
      for (int k = 0; k < 4; k++) { const double px = jround(xs[k] * HZ_Q), pz = jround(zs[k] * HZ_Q); put(nv + k, px, y0, pz, wc, rc); put(nv + 4 + k, px, y1, pz, wc, rc); } // (a corner is its walls' and its roof's: the program takes the roof's colour on faces looking up)
      static const u8 F[HZ_BOX_I] = {0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4, 4, 6, 5, 4, 7, 6}; for (int k = 0; k < HZ_BOX_I; k++) I[ni++] = (X)(nv + F[k]); nv += 8;
    }
  }
  // a group's tops and walls from w, its corner at (ox, oz); at: where each index block goes on (-x is 1, -z 3, tops 4, +x 0, +z 2)
  template <class X> void relief(const i16* w, int nT, int nW, double r, double ox, double oz, X* I, i32* at) {
    auto quad = [&](int f, const double (*v)[3], u32 c) { for (int k = 0; k < 4; k++) put(nv + k, jround((v[k][0] + ox) * HZ_Q), jround(v[k][1] * HZ_Q), jround((v[k][2] + oz) * HZ_Q), c, c); X* i = I + at[f]; at[f] += 6; i[0] = i[3] = (X)nv; i[1] = (X)(nv + 1); i[2] = i[4] = (X)(nv + 2); i[5] = (X)(nv + 3); nv += 4; };
    for (; nT--; w += 6) { const double xa = w[0] * r, za = w[1] * r, xb = xa + w[2] * r, zb = za + w[3] * r, y = w[4] / 4.0, v[4][3] = {{xa, y, za}, {xa, y, zb}, {xb, y, zb}, {xb, y, za}}; quad(4, v, tint(w[5], 0)); }
    for (; nW--; w += 7) {
      const int f = w[0], i = w[1], j = w[2], L = w[3]; const double y0 = w[4] / 4.0, y1 = w[5] / 4.0; const u32 c = tint(w[6], 0);
      if (f < 2) { const double x = (f ? i : i + 1) * r, a = j * r, b = (j + L) * r, p = f ? a : b, q = f ? b : a, v[4][3] = {{x, y0, p}, {x, y0, q}, {x, y1, q}, {x, y1, p}}; quad(f, v, c); }
      else { const double z = (f == 2 ? j + 1 : j) * r, a = i * r, b = (i + L) * r, p = f == 2 ? a : b, q = f == 2 ? b : a, v[4][3] = {{p, y0, z}, {q, y0, z}, {q, y1, z}, {p, y1, z}}; quad(f, v, c); }
    }
  }
  // its cull pieces, a box each, in its own order (six numbers each)
  template <class X> void pieces(const X* I) {
    const int n = (ni + 3 * HZ_PIECE - 1) / (3 * HZ_PIECE); i16* o = anew<i16>(n * 6 + 6); out.run = (uptr)o; out.nrun = n; i16 b[6] = {32767, 32767, 32767, -32768, -32768, -32768};
    for (int a = 0; a < ni; a += 3 * HZ_PIECE, o += 6) {
      for (int c = 0; c < 3; c++) { o[c] = 32767; o[c + 3] = -32768; }
      for (int i = a, e = a + 3 * HZ_PIECE < ni ? a + 3 * HZ_PIECE : ni; i < e; i++) { const i16* p = P + I[i] * 4; for (int c = 0; c < 3; c++) { if (p[c] < o[c]) o[c] = p[c]; if (p[c] > o[c + 3]) o[c + 3] = p[c]; } }
      for (int c = 0; c < 3; c++) { if (o[c] < b[c]) b[c] = o[c]; if (o[c + 3] > b[c + 3]) b[c + 3] = o[c + 3]; }
    }
    for (int c = 0; c < 6; c++) out.box[c] = n ? b[c] : 0;
  }
  template <class X> void fill(X* I) {
    const i16* w = W; nv = ni = 0; HzMesh& m = me.p[out.slot];
    if (J.kind == JOB_BOXES) box(w, span.p[1] / HZ_BW, 0, 0, I);
    else if (J.kind == JOB_REST) { const HzGroup& g = R[J.r]; for (int c = 1; c <= 4; c++) for (int i = 0; i < g.nt; i++) { const HzTile& t = T[g.t[i]]; if (t.g != J.k || !t.n[c]) continue; box(w, t.n[c], t.cx - out.x, t.cz - out.z, I); w += t.n[c] * HZ_BW; } }
    else {
      const int n = J.kind == JOB_BLOCK ? J.n : 1; int nT = 0, nW = 0, nf[4] = {0, 0, 0, 0}; const i16* q = w;
      for (int i = 0; i < n; i++) { const i32* rg = J.kind == JOB_BLOCK ? R[J.set[i] >> 3].rg[J.set[i] & 7] : R[J.r].rg[J.k]; nT += rg[1]; nW += rg[2]; q += rg[1] * 6; for (int k = 0; k < rg[2]; k++, q += 7) nf[q[0]]++; }
      const i32 t0 = (nf[1] + nf[3]) * 6, t1 = t0 + nT * 6; i32 at[5] = {t1, 0, t1 + nf[0] * 6, nf[1] * 6, t0}; const i32 fo[6] = {0, nf[1] * 6, t0, t1, at[2], (nT + nW) * 6}; memcpy(m.fo, fo, sizeof fo); // (so the walls facing away from a camera off to one side are left out of the range: facing)
      for (int i = 0; i < n; i++) { const int s = J.set[i]; const HzGroup& g = J.kind == JOB_BLOCK ? R[s >> 3] : R[J.r]; const int l = J.kind == JOB_BLOCK ? s & 7 : J.k; relief(w, g.rg[l][1], g.rg[l][2], HZ_RES[l], g.x0 - out.x, g.z0 - out.z, I, at); w += g.rg[l][1] * 6 + g.rg[l][2] * 7; }
      ni = fo[5];
    }
    pieces(I);
  }
  // the next mesh, from the words asked for (W)
  HzOut* make() {
    const bool bx = J.kind == JOB_BOXES || J.kind == JOB_REST; int q = 0; if (bx) { for (int i = 1; i < span.n; i += 2) q += span.p[i] / HZ_BW; } else if (J.kind == JOB_BLOCK) for (int i = 0; i < J.n; i++) { const i32* rg = R[J.set[i] >> 3].rg[J.set[i] & 7]; q += rg[1] + rg[2]; } else q = R[J.r].rg[J.k][1] + R[J.r].rg[J.k][2];
    if (J.kind == JOB_BOXES) { out.x = T[J.r].cx; out.z = T[J.r].cz; } else if (J.kind == JOB_BLOCK) { out.x = B[J.r].x0 + 2 * gs; out.z = B[J.r].z0 + 2 * gs; } else { out.x = R[J.r].x0 + gs / 2; out.z = R[J.r].z0 + gs / 2; }
    const int v = q * (bx ? 8 : 4), n = q * (bx ? HZ_BOX_I : 6), wide = v > 65535; out.slot = mesh(); P = anew<i16>(v * 4); Cl = anew<u8>(v * 4); Rf = bx ? anew<u8>(v * 4) : Cl; void* I = aalloc(n * (wide ? 4 : 2));
    if (wide) fill((u32*)I); else fill((u16*)I); out.nv = nv; out.ni = ni; out.wide = wide; out.P = (uptr)P; out.Cl = (uptr)Cl; out.Rf = (uptr)Rf; out.I = (uptr)I;
    if (J.kind == JOB_BOXES) T[J.r].m = out.slot; else if (J.kind == JOB_RELIEF) R[J.r].m[J.k] = out.slot; else if (J.kind == JOB_REST) R[J.r].rest[J.n].m = out.slot; else { HzBlock& b = B[J.r]; drop(b.m); b.m = out.slot; b.ns = J.n; memcpy(b.sig, J.set, J.n * 4); }
    J.kind = JOB_NONE; return &out;
  }
  void end() { hfree(T); hfree(R); hfree(B); hfree(low); hfree(from); hfree(me.p); hfree(told.p); hfree(gone.p); hfree(span.p); }
};
}

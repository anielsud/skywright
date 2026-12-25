// The baked layout's retaining walls and railways, as they are kept: what the layout's worker made of each chunk (walls: src/layout/walls.js; railways: draw.js railBuffers), told once as it
// comes, kept till the chunk goes. Drawn from here by things.h (lined): nothing of it is held or joined up by the page. Told by src/layout/liningK.js.
//   Course    one kind of thing a chunk has: its corners' places and normals, `more` (a wall's place in its picture, 8 bytes; a rail's colour and metalness, 4), its triangles
//   Lined   a chunk: its parts, the level it is drawn at, what draws those that are its own
//   Joint   a square of SIDE x SIDE chunks: what is drawn as one of all of them. The coarse chunks' walls (a chunk's own till they are in it), every chunk's bed, decks and tubes
// The rails and sleepers are a chunk's own and a fine one's only: under a pixel further off.
#pragma once
#include "row.h"
namespace game {
enum { L_WALL, L_BED, L_DECK, L_TUBE, L_NEAR, L_PARTS };
struct Course {
  float *pos, *nor; u8* more; u32* ix; i32 nv, ni;
  template <class T> static T* longer(T* p, int n, int m) { T* q = (T*)halloc((n + m) * (int)sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); hfree(p); return q; }
  // n corners and k triangles' corners after those it has; wide: how many bytes `m` has a corner; one: every corner's (4 bytes), or 0
  void add(int n, const float* p, const float* q, const u8* m, int wide, const u8* one, int k, const u32* I) {
    if (!n || !k) return; pos = longer(pos, nv * 3, n * 3); nor = longer(nor, nv * 3, n * 3); ix = longer(ix, ni, k); memcpy(pos + nv * 3, p, n * 12); memcpy(nor + nv * 3, q, n * 12); for (int i = 0; i < k; i++) ix[ni + i] = I[i] + (u32)nv;
    if (wide) { more = longer(more, nv * wide, n * wide); if (one) for (int i = 0; i < n; i++) memcpy(more + (nv + i) * 4, one, 4); else memcpy(more + nv * wide, m, n * wide); } nv += n; ni += k;
  }
  void free() { hfree(pos); hfree(nor); hfree(more); hfree(ix); }
};
struct Lined { i32 x, z, level, wall, near; bool own; Course p[L_PARTS]; }; // (level: 0 not drawn yet, 1 coarse, 2 fine; wall, near: the items that draw its own, or -1; own: its walls are drawn by itself)
struct Joint { i32 x, z, item[L_NEAR]; int due; double at; }; // (due: 1 its walls to be joined again, 2 its railways; at: when they last were, ms)
struct Lining {
  static constexpr int SIDE = 4; Row<Lined> c; Row<Joint> b; Row<i32> gone; u8 rail[2][4]; // (gone: items to let go of; rail: the sleepers' and the steel's)
  static int cell(int i) { return i >= 0 ? i / SIDE : -((SIDE - 1 - i) / SIDE); }
  int find(int x, int z) const { for (int i = 0; i < c.n; i++) if (c.p[i].x == x && c.p[i].z == z) return i; return -1; }
  Lined& at(int x, int z) { const int i = find(x, z); if (i >= 0) return c.p[i]; Lined l = {}; l.x = x; l.z = z; l.wall = l.near = -1; l.own = true; c.push(l); return c.p[c.n - 1]; }
  bool in(const Lined& l, const Joint& q) const { return cell(l.x) == q.x && cell(l.z) == q.z; }
  void again(const Lined& l, int what) { const int x = cell(l.x), z = cell(l.z); for (int i = 0; i < b.n; i++) if (b.p[i].x == x && b.p[i].z == z) { b.p[i].due |= what; return; } b.push({x, z, {-1, -1, -1, -1}, what, -1e9}); }
  static bool railed(const Lined& l) { return l.p[L_BED].nv || l.p[L_DECK].nv || l.p[L_TUBE].nv; }
  void part(int x, int z, int what, int n, const float* p, const float* q, const u8* m, int k, const u32* I) {
    if (!n || !k) return; Lined& l = at(x, z); if (what == L_WALL) l.p[L_WALL].add(n, p, q, m, 8, 0, k, I); else if (what >= L_NEAR) { l.p[L_NEAR].add(n, p, q, 0, 4, rail[what - L_NEAR], k, I); return; } else l.p[what].add(n, p, q, 0, 0, 0, k, I);
    if (what != L_WALL || l.level == 1) again(l, what == L_WALL ? 1 : 2);
  }
  // a rail bridge's piers, with its deck: n of x, z, its top, the way it faces, half its width; g: the ground under each. Only where the deck is HIGH m or more over it
  void piers(int x, int z, int n, const double* R, const double* g) {
    static constexpr double HIGH = 3, HALF = 0.8; float *P = anew<float>(n * 72 + 1), *N = anew<float>(n * 72 + 1); u32* I = anew<u32>(n * 24 + 1); int k = 0;
    for (int i = 0; i < n; i++, R += 6) { const double top = R[2], ux = R[3], uz = R[4], w = R[5], foot = g[i] - 1; if (top - g[i] < HIGH) continue; const double C[4][2] = {{-HALF, -w}, {HALF, -w}, {HALF, w}, {-HALF, w}};
      for (int s = 0; s < 4; s++) { double q[2][2]; for (int e = 0; e < 2; e++) { const double* a = C[(s + e) & 3]; q[e][0] = R[0] + ux * a[0] - uz * a[1]; q[e][1] = R[1] + uz * a[0] + ux * a[1]; }
        const double V[4][3] = {{q[0][0], foot, q[0][1]}, {q[1][0], foot, q[1][1]}, {q[1][0], top, q[1][1]}, {q[0][0], top, q[0][1]}}; static const u8 T[2][3] = {{0, 1, 2}, {0, 2, 3}};
        for (const u8* t : T) { double u[3], v[3]; for (int e = 0; e < 3; e++) { u[e] = V[t[1]][e] - V[t[0]][e]; v[e] = V[t[2]][e] - V[t[0]][e]; } const double nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; double l = hyp3(nx, ny, nz); if (l == 0) l = 1;
          for (int j = 0; j < 3; j++, k++) { for (int e = 0; e < 3; e++) P[k * 3 + e] = (float)V[t[j]][e]; N[k * 3] = (float)(nx / l); N[k * 3 + 1] = (float)(ny / l); N[k * 3 + 2] = (float)(nz / l); I[k] = (u32)k; } } } }
    part(x, z, L_DECK, k, P, N, 0, k, I);
  }
  // the level a chunk is drawn at: a coarse one's walls go with its square's; its own again at once when it turns fine
  void level(int x, int z, int k) { const int i = find(x, z); if (i < 0) { if (k) at(x, z).level = k; return; } Lined& l = c.p[i]; if (l.level == k) return; if ((l.level == 1 || k == 1) && l.p[L_WALL].nv) again(l, 1); l.level = k; if (k != 1) l.own = true; }
  void drop(int x, int z) {
    const int i = find(x, z); if (i < 0) return; Lined l = c.p[i]; if (l.wall >= 0) gone.push(l.wall); if (l.near >= 0) gone.push(l.near); again(l, (l.p[L_WALL].nv ? 1 : 0) | (railed(l) ? 2 : 0)); for (Course& p : l.p) p.free(); c.cut(i);
  }
  // nothing of it is drawn any more, or not yet
  void afresh() { gone.n = 0; for (int i = 0; i < c.n; i++) { Lined& l = c.p[i]; l.wall = l.near = -1; l.own = true; } for (int i = 0; i < b.n; i++) { Joint& q = b.p[i]; for (i32& k : q.item) k = -1; q.due = 3; q.at = -1e9; } }
  void end() { for (int i = 0; i < c.n; i++) for (Course& p : c.p[i].p) p.free(); hfree(c.p); hfree(b.p); hfree(gone.p); hfree(this); }
};
}

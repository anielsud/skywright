// The ground's drawing (game/ARCHITECTURE.md "Draw layers"): the pieces a ground layer has in the render core, in sets (a chunk of
// streets, a block of far ones, a tile of the outer land), which program each needs where it is (its box against the tunnels'
// mouths, the far imagery's edge, a city's paving), what is shown, and when a set is ready to draw: a chunk's first drawing cuts the
// ground before it away only then, and what it takes the place of is drawn till then. The page's side makes the meshes and sets
// the materials (src/landK.js).
#pragma once
#include "stream.h"
namespace game {
enum { NEED_T = 1, NEED_R = 2, NEED_S = 4, NEED_E = 8, NEED_C = 16 }; // (tunnel mouths, rock bands, terrain shadow, far imagery's edge, city paving: groundKit.js)
struct Place { double rock, shadow, sx, sz, sk, cx, cz, ck; }; // (a material's: rockK.w, shadowOn, satHiR and coverR: a corner and 1 / the span, 0 none)
struct Mouths { double n, x0, z0, x1, z1, lo, hi; };
struct Bit { u32 id; i32 set, next; i16 ok, place; u8 used, need, sent; float b[6]; }; // (a piece: its drawable; ok: what its program waits on; place: -1 any program does)
struct Set { i32 first, *of, nof; u8 used, kind, ready, hide, old, leave; i32 k; double b[4]; }; // (of: a block's chunks; k: a fine set's chunk)
enum { SET_FINE = 0, SET_BLOCK = 1, SET_OTHER = 2 };
struct Land {
  Stream* s; Mouths m; Place pl[8]; Row<Bit> p; Row<Set> g; Row<u8> ok; Row<i32> held, gone, again, marks; Row<u32> show; i32 nn, *fine, *block, ver;
  // which features the ground at a box needs, seen with a place's material
  int need(const Bit& q) const {
    if (q.place < 0) return 0; const Place& u = pl[q.place]; const float* b = q.b; int n = 0;
    if (m.n > 0 && b[0] < m.x1 && b[3] > m.x0 && b[2] < m.z1 && b[5] > m.z0 && b[1] < m.hi && b[4] > m.lo) n |= NEED_T;
    if (u.rock > 0) n |= NEED_R; if (u.shadow > 0) n |= NEED_S;
    if (!(u.sk > 0) || b[0] < u.sx + 0.01 / u.sk || b[3] > u.sx + 0.99 / u.sk || b[2] < u.sz + 0.01 / u.sk || b[5] > u.sz + 0.99 / u.sk) n |= NEED_E; // (its uv 1% inside every edge)
    if (u.ck > 0 && b[0] < u.cx + 1 / u.ck && b[3] > u.cx && b[2] < u.cz + 1 / u.ck && b[5] > u.cz) n |= NEED_C;
    return n;
  }
  template <class T> static int slot(Row<T>& r) { for (int i = 0; i < r.n; i++) if (!r.p[i].used) return i; T z; memset(&z, 0, sizeof z); r.push(z); return r.n - 1; }
  int set(int kind, int k) { const int i = slot(g); Set& q = g.p[i]; memset(&q, 0, sizeof q); q.used = 1; q.kind = (u8)kind; q.first = -1; q.k = k; if (kind == SET_FINE) fine[k] = i; return i; }
  int add(int st, u32 id, int k, int place, const float* b) { const int i = slot(p); Bit& q = p.p[i]; memset(&q, 0, sizeof q); q.used = 1; q.id = id; q.set = st; q.ok = (i16)k; q.place = (i16)place; memcpy(q.b, b, 24); q.next = g.p[st].first; g.p[st].first = i; q.need = (u8)need(q); return i; }
  // a block's set: the chunks merged in it; the one before drawn till each of those is ready elsewhere
  void chunks(int st, const i32* k, int n) { Set& q = g.p[st]; q.of = (i32*)halloc(n * 4 + 4); memcpy(q.of, k, n * 4); q.nof = n; for (int i = 0; i < n; i++) block[k[i]] = st; }
  // made again: drawn till what takes its place is ready (step)
  void retire(int st) { g.p[st].old = 1; for (int i = 0; i < nn; i++) if (block[i] == st) block[i] = -1; }
  void free(int st) {
    Set& q = g.p[st]; if (!q.used) return; for (int i = q.first; i >= 0; i = p.p[i].next) p.p[i].used = 0; hfree(q.of); q.of = 0;
    if (q.kind == SET_FINE && fine[q.k] == st) fine[q.k] = -1; if (q.kind == SET_BLOCK) for (int i = 0; i < nn; i++) if (block[i] == st) block[i] = -1; q.used = 0;
  }
  bool ready(int k) const { const int i = s->p[k].shown == FINE ? fine[k] : block[k]; return i >= 0 && g.p[i].ready && !(g.p[i].kind == SET_FINE && g.p[i].leave); }
  // the mouths or a place's numbers changed: the pieces that need another program (again)
  int look() { again.n = 0; for (int i = 0; i < p.n; i++) { Bit& q = p.p[i]; if (!q.used || q.place < 0) continue; const int n = need(q); if (n != q.need) { q.need = (u8)n; again.push(i); } } return again.n; }
  // a frame: what to show or hide (show: a VISIBILITY record's words), whose first drawing is in (marks), which sets go (gone)
  int wasOn;
  int step(int on) {
    const bool said = on == wasOn; wasOn = on; show.n = marks.n = gone.n = 0; /* (the layer hidden, or shown: the page has set every one of its drawables at once, so all are said again) */ const bool cut = s && s->ver != ver; if (cut) ver = s->ver;
    for (int i = 0; i < g.n; i++) {
      Set& q = g.p[i]; if (!q.used) continue; if (q.kind == SET_OTHER && s && (cut || q.hide == 2)) q.hide = q.b[2] > q.b[0] && s->covered(q.b[0], q.b[1], q.b[2], q.b[3]);
      bool all = true; for (int a = q.first; a >= 0; a = p.p[a].next) { Bit& t = p.p[a]; const bool o = ok.p[t.ok], v = on && o && !q.hide; all = all && o; if (v != t.sent || !said) { t.sent = v; show.push(t.id | (v ? 0x80000000u : 0)); } }
      q.ready = all;
    }
    for (int i = 0; i < held.n;) { const int k = held.p[i]; if (!s->p[k].shown) held.cut(i); else if (ready(k)) { held.cut(i); marks.push(k); } else i++; }
    for (int i = 0; i < g.n; i++) {
      Set& q = g.p[i]; if (!q.used) continue;
      if (q.leave && ready(q.k)) gone.push(i);
      else if (q.old) { bool w = false; for (int a = 0; a < q.nof && !w; a++) w = s->p[q.of[a]].shown && !ready(q.of[a]); if (!w) gone.push(i); }
    }
    return show.n;
  }
  void hold(int k) { for (int i = 0; i < held.n; i++) if (held.p[i] == k) return; held.push(k); }
  void drop(int k) { for (int i = 0; i < held.n; i++) if (held.p[i] == k) { held.cut(i); return; } }
  void end() { for (int i = 0; i < g.n; i++) hfree(g.p[i].of); hfree(p.p); hfree(g.p); hfree(ok.p); hfree(held.p); hfree(gone.p); hfree(again.p); hfree(marks.p); hfree(show.p); hfree(fine); hfree(block); }
};
}

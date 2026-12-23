// Finished records for the render core, written by the game's module and appended to the frame's packet as they are
// (src/gfx/gfx.js records; their layouts: gfx/INTERFACE.md): a word of what it is and its flags, its payload's bytes, the payload.
// Look: a material instance's parameters and the numbers it was last given: what differs is sent, nothing else.
#pragma once
#include "stream.h"
namespace game {
enum { REC_PARAM = 0x0131, REC_XFORM = 0x0210, REC_RANGE = 0x0213, REC_GLOBALS = 0x0220 };
static inline bool differ(const void* a, const void* b, int words) { const u32 *p = (const u32*)a, *q = (const u32*)b; for (int i = 0; i < words; i++) if (p[i] != q[i]) return true; return false; }
struct Tape {
  u32* w; i32 n, cap, count; // (n: words, count: records)
  void clear() { n = count = 0; }
  u32* rec(u32 op, int words) {
    if (n + words + 2 > cap) { const int c = (n + words + 2) * 2; u32* q = (u32*)halloc(c * 4); if (n) memcpy(q, w, n * 4); hfree(w); w = q; cap = c; }
    u32* p = w + n; p[0] = op; p[1] = (u32)words * 4; n += words + 2; count++; return p + 2;
  }
  void param(u32 mi, int pid, int type, const float* v, int k) { u32* p = rec(REC_PARAM, 3 + k); p[0] = mi; p[1] = (u32)pid | (u32)type << 16; p[2] = 1; memcpy(p + 3, v, k * 4); }
  void xform(u32 id, const float* m) { u32* p = rec(REC_XFORM, 18); p[0] = 1; p[1] = id; memcpy(p + 2, m, 64); }
  void range(u32 id, int from, int k) { u32* p = rec(REC_RANGE, 3); p[0] = id; p[1] = (u32)from; p[2] = (u32)k; }
  void end() { hfree(w); w = 0; n = cap = 0; }
};
struct Ent { i32 pid, type, words, src; }; // (src: where in the shared numbers; ~src: where in the instance's own)
struct Look {
  u32 mi; i32 n; Ent* e; float *own, *last;
  void send(Tape& t, const float* bank) {
    float* l = last;
    for (int i = 0; i < n; i++) { const Ent& a = e[i]; const float* v = a.src >= 0 ? bank + a.src : own + ~a.src; if (differ(l, v, a.words)) { memcpy(l, v, a.words * 4); t.param(mi, a.pid, a.type, v, a.words); } l += a.words; }
  }
};
static Look* newLook(u32 mi, const Ent* e, int n, int nown) {
  int k = 0; for (int i = 0; i < n; i++) k += e[i].words;
  Look* l = (Look*)halloc(sizeof(Look) + n * sizeof(Ent) + (nown + k) * 4); l->mi = mi; l->n = n; l->e = (Ent*)(l + 1); l->own = (float*)(l->e + n); l->last = l->own + nown;
  memcpy(l->e, e, n * sizeof(Ent)); memset(l->own, 0, nown * 4); memset(l->last, 0xff, k * 4); return l; // (0xff: no number that is ever sent)
}
}

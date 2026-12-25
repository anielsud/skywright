// The baked layout's chunks as they are drawn (src/layout/chunksK.js is the page's side): what a worker made of each (chunkBlock.h), put in once and read from where it lies, and what follows
// from which of them is drawn at which level (stream.h `shown`). It lives as long as the Layout; the drawing (land.h) comes and goes with the flights.
//   squares   SIDE x SIDE chunks: those of them drawn coarse are one mesh a kind, laid together again when one comes, goes or turns fine (due: in the order they became so)
//   skirts    a wall on a drawn chunk's side to today's ground there, where no drawn chunk is beside it: the two needn't meet, and the sky showed through (#297). All of them one mesh.
//             Today's heights are the World's module's: what is wanted is listed (wants), the page fills them in in one call (told)
//   water     a fine chunk's own from its block, the coarse ones' by their square, as it was last laid together; `ver`: something came or went (waters.h takes it up in the same frame).
//             A chunk turned coarse keeps its fine water till its square has it; one gone keeps its block till the square is laid together without it: the sea is cut out under them all the while
//   held      in flight a chunk's first drawing waits in the Land till it can be seen whole (land.h marks); only then is today's ground cut away under it, and its skirts are made
// When a square or the skirts may be laid together (the frame's share of time) is the page's to say (src/layout/runtime.js update); how soon again, here.
#pragma once
#include "streets.h"
#include "lining.h"
namespace game {
struct Chunks {
  static constexpr int SIDE = 4; static constexpr double AGAIN = 400, LONG_AGO = -1e9; // (AGAIN: ms between two times a square, or the skirts, are laid together: while the start's chunks arrive one after another each did its whole square again, #371)
  struct Hem { float* v; i32 n; }; // (a side's skirt: n quads, 4 corners each, then their normals)
  struct Baked { u8* b[2]; u32 wet; u8 cliff; Hem hem[4]; }; // (b: its block, coarse and fine; wet: its own water is drawn: which time, 0 not; hem: west, east, south, north, as the block has its sides)
  struct Quarter { double at; u32 wet; u8 due; Row<const u8*> of; Row<u8*> gone; }; // (at: when last laid together, ms; of: the blocks its water is from; gone: those of them whose chunk isn't there any more)
  struct Want { i32 k; u8 side, lv, add, dead; }; // (dead: a chunk beside it has been drawn since)
  Stream* s; Lining* lin; land::Land* L; Baked* c; Quarter* q; i32 qi, qj, qn, qm, drawn; u32 ver, stamp; Row<i32> dirty; Row<Want> wants; Row<double> pts; double hemAt; u8 lit, cliffs, hemDue, hemAdd; // (qi, qj, qn, qm: the squares' grid; lit: a skirt is lit as the ground at its top, a place with cliff detail; cliffs: that has a material of its own)

  static int cell(int i) { return i >= 0 ? i / SIDE : -((SIDE - 1 - i) / SIDE); }
  void open(Stream* st, bool li) { s = st; lit = li; ver = 1; hemAt = LONG_AGO; const int nn = s->n * s->n; c = (Baked*)halloc(nn * sizeof(Baked)); memset((void*)c, 0, nn * sizeof(Baked)); qi = cell(s->i0); qj = cell(s->j0); qn = cell(s->i0 + s->n - 1) - qi + 1; qm = cell(s->j0 + s->n - 1) - qj + 1; q = (Quarter*)halloc(qn * qm * sizeof(Quarter)); memset((void*)q, 0, qn * qm * sizeof(Quarter)); for (int i = 0; i < qn * qm; i++) q[i].at = LONG_AGO; }
  int ix(int k) const { return s->i0 + k % s->n; }
  int iz(int k) const { return s->j0 + k / s->n; }
  int beside(int k, int side) const { const int d = side & 1 ? 1 : -1; return s->at(ix(k) + (side < 2 ? d : 0), iz(k) + (side < 2 ? 0 : d)); }
  int square(int k) const { return (cell(iz(k)) - qj) * qn + cell(ix(k)) - qi; }
  void again(int i) { if (!q[i].due) { q[i].due = 1; dirty.push(i); } }
  // the chunks of a square drawn coarse, by their numbers
  int members(int i, i32* k) const { int n = 0; const int a = (i % qn + qi) * SIDE, b = (i / qn + qj) * SIDE; for (int z = 0; z < SIDE; z++) for (int x = 0; x < SIDE; x++) { const int j = s->at(a + x, b + z); if (j >= 0 && s->p[j].shown == COARSE) k[n++] = j; } return n; }

  // ---- what comes and goes
  // a chunk's block at a level (from the heap, kept here from now on)
  void put(int k, int lv, u8* b, bool cliff) { let(k, lv); c[k].b[lv - 1] = b; if (lv == FINE) c[k].cliff = cliff; }
  void let(int k, int lv) { u8*& b = c[k].b[lv - 1]; if (!b) return; Quarter& Q = q[square(k)]; for (int i = 0; lv == COARSE && i < Q.of.n; i++) if (Q.of.p[i] == b) { Q.gone.push(b); b = 0; return; } hfree(b); b = 0; }
  // the walls and the railways of a fine chunk's block, which the block doesn't keep (tail: the rest of its bytes), to what draws them; ground: under each of the bridges' piers
  void works(int k, const u8* tail, const double* ground, bool walls) {
    const u8* B = c[k].b[FINE - 1]; if (!lin || !B) return; const i32* I = inBlock<i32>(B, CB_INFO); const int x = ix(k), z = iz(k); auto at = [&](int slot) { return tail + ((const i32*)B)[slot * 2] - I[IN_KEPT]; };
    auto part = [&](int what, int slot, int more, int to, bool wide) { const int n = countIn(B, slot) / 3, ni = countIn(B, to); if (!n) return; const u32* t = (const u32*)at(to); if (!wide) { u32* w = anew<u32>(ni); for (int i = 0; i < ni; i++) w[i] = ((const u16*)t)[i]; t = w; } lin->part(x, z, what, n, (const float*)at(slot), (const float*)at(slot + 1), more ? at(more) : 0, ni, t); };
    for (int r = 0; r < 5; r++) part(L_BED + r, CB_RAILS + r * 3, 0, CB_RAILS + r * 3 + 2, I[IN_RAILS + r]); if (countIn(B, CB_PIERS)) lin->piers(x, z, countIn(B, CB_PIERS) / 6, (const double*)at(CB_PIERS), ground); if (walls) part(L_WALL, CB_WALL, CB_WALL + 2, CB_WALL + 3, I[IN_WALL]);
  }
  // a chunk drawn at a level (or at `other`, that one not in): 1, with records to send. hold: its first drawing waits till it is all there; fade: turning fine it fades in from the coarse level's look (#521)
  bool show(int k, int lv, int other, bool hold, bool fade) {
    if (!c[k].b[lv - 1]) lv = other; if (!lv || !c[k].b[lv - 1]) return false; const int was = s->p[k].shown; const u8* B = c[k].b[lv - 1];
    if (!s->p[k].drawn) { if (hold && L) L->hold(k); else mark(k, lv); }
    if (lv == COARSE || was == COARSE) again(square(k)); if (lv == FINE) { dry(k); if (countIn(B, CB_WATER)) { c[k].wet = ++stamp; ver++; } }
    s->show(k, lv, fade); if (lin) lin->level(ix(k), iz(k), lv); if (!L) return false; const int f = L->fine[k];
    if (lv == COARSE) { if (f >= 0) L->g.p[f].leave = 1; return false; } // (its fine drawing stays till its square is there with it)
    if (f >= 0) { L->g.p[f].leave = 0; return false; } // (fine again before that: what is drawn stays)
    L->begin(); land::fine(*L, k, c[k].cliff && cliffs, B); return true;
  }
  void dry(int k) { if (c[k].wet) { c[k].wet = 0; ver++; } }
  // a chunk's first drawing: today's ground and roads are not drawn there from now on, and its skirts start
  void mark(int k, int lv) { if (s->p[k].drawn) return; s->mark(k, true); drawn++; for (int e = 0; e < 4; e++) { const int o = beside(k, e); if (o >= 0 && s->p[o].drawn) cut(o, e ^ 1); else want(k, e, lv, true); } }
  // a chunk let go, with all that hangs on it: 1, with records to send
  bool drop(int k) {
    const Patch was = s->p[k]; s->drop(k); if (lin) lin->drop(ix(k), iz(k)); dry(k); if (was.shown == COARSE) again(square(k)); if (L) { L->begin(); if (L->fine[k] >= 0) L->free(L->fine[k]); L->unhold(k); }
    for (int e = 0; e < 4; e++) cut(k, e); if (was.drawn) { drawn--; for (int e = 0; e < 4; e++) { const int o = beside(k, e); if (o >= 0 && s->p[o].drawn && s->p[o].shown) want(o, e ^ 1, s->p[o].shown, false); } } let(k, COARSE); let(k, FINE); return L != 0;
  }

  // ---- the squares
  // the first of those to be laid together that may be again (now, ms), -1 none
  int due(double now) const { for (int i = 0; i < dirty.n; i++) if (!(now - q[dirty.p[i]].at < AGAIN)) return dirty.p[i]; return -1; }
  bool join(int i, double now) {
    for (int k = 0; k < dirty.n; k++) if (dirty.p[k] == i) { dirty.cut(k); break; } Quarter& Q = q[i]; Q.due = 0; if (Q.wet) { Q.wet = 0; ver++; } for (int k = 0; k < Q.gone.n; k++) hfree(Q.gone.p[k]); Q.gone.n = Q.of.n = 0;
    i32 m[SIDE * SIDE]; const int n = members(i, m); for (int k = 0; k < n; k++) { dry(m[k]); const u8* B = c[m[k]].b[COARSE - 1]; if (countIn(B, CB_WATER)) Q.of.push(B); } if (Q.of.n) { Q.wet = ++stamp; ver++; } Q.at = n ? now : LONG_AGO; if (!L) return false; L->begin(); lay(i, m, n); return true;
  }
  void lay(int i, const i32* m, int n) { const u8* B[SIDE * SIDE]; for (int k = 0; k < n; k++) B[k] = c[m[k]].b[COARSE - 1]; land::block(*L, ((i % qn + qi) << 16) ^ ((i / qn + qj) & 0xffff), m, n, B); }

  // ---- the skirts
  void want(int k, int side, int lv, bool add) { const u8* B = c[k].b[lv - 1]; const Brink* E = inBlock<Brink>(B, CB_SIDES + side); const int n = countIn(B, CB_SIDES + side); if (n < 2) return; const double at = side < 2 ? (ix(k) + (side & 1)) * s->S : (iz(k) + (side & 1)) * s->S; wants.push({k, (u8)side, (u8)lv, add, 0}); for (int i = 0; i < n; i++) { pts.push(side < 2 ? at : (double)E[i].along); pts.push(side < 2 ? (double)E[i].along : at); } }
  void cut(int k, int side) { for (int i = 0; i < wants.n; i++) if (wants.p[i].k == k && wants.p[i].side == side) wants.p[i].dead = 1; Hem& h = c[k].hem[side]; if (h.v) { hfree(h.v); h = {}; hemDue = 1; } }
  // today's heights at the points it wanted: the skirts made, where there is anything to close
  void told(const double* T) {
    for (int w = 0; w < wants.n; w++) {
      const Want W = wants.p[w]; const u8* B = c[W.k].b[W.lv - 1]; const Brink* E = inBlock<Brink>(B, CB_SIDES + W.side); const int n = countIn(B, CB_SIDES + W.side); const bool ew = W.side < 2; const float at = (float)(ew ? (ix(W.k) + (W.side & 1)) * s->S : (iz(W.k) + (W.side & 1)) * s->S), out = W.side & 1 ? 1.f : -1.f; Vec<float> P, N;
      for (int i = 0; i + 1 < n; i++) {
        const Brink &a = E[i], &b = E[i + 1]; const double low = lo(lo(a.y, b.y), lo(T[i], T[i + 1])) - 0.3, high = hi(hi(a.y, b.y), hi(T[i], T[i + 1])); if (high - low < 0.35) continue;
        for (int v = 0; v < 4; v++) { const Brink& e = v == 1 || v == 2 ? b : a; const float y = (float)(v < 2 ? high : low); float* p = P.add(3); p[0] = ew ? at : e.along; p[1] = y; p[2] = ew ? e.along : at; float* m = N.add(3); if (lit) memcpy(m, e.n, 12); else { m[0] = ew ? out : 0; m[1] = 0; m[2] = ew ? 0 : out; } } // (with cliff detail (#565) lit as the ground at its top edge: where a cliff's lifted edge meets today's terrain it reads as that ground, not as a dark line)
      }
      T += n; if (!P.n) continue; hemDue = 1; hemAdd |= W.add; if (W.dead) continue; Hem& h = c[W.k].hem[W.side]; hfree(h.v); h.n = P.n / 12; h.v = (float*)halloc(P.n * 8); memcpy(h.v, P.p, P.n * 4); memcpy(h.v + P.n, N.p, P.n * 4);
    }
    wants.n = pts.n = 0;
  }
  // (one gone only, hidden under the chunk drawn there now: with the others, not at once, #469)
  bool hemsDue(double now) const { return hemDue && (hemAdd || now - hemAt >= AGAIN); }
  bool hems(double now) { hemDue = hemAdd = 0; hemAt = now; if (!L) return false; L->begin(); layHems(); return true; }
  void layHems() {
    int n = 0; const int nn = s->n * s->n; for (int k = 0; k < nn; k++) for (const Hem& h : c[k].hem) n += h.n; float *P = anew<float>(n * 12 + 1), *N = anew<float>(n * 12 + 1); u32* I = anew<u32>(n * 6 + 1); int o = 0;
    for (int k = 0; k < nn; k++) for (const Hem& h : c[k].hem) { if (!h.n) continue; memcpy(P + o * 12, h.v, h.n * 48); memcpy(N + o * 12, h.v + h.n * 12, h.n * 48); o += h.n; }
    for (int i = 0; i < n; i++) { const u32 b = (u32)i * 4, t[6] = {b, b + 1, b + 2, b, b + 2, b + 3}; memcpy(I + i * 6, t, 24); } land::skirts(*L, n * 4, P, N, I, n * 6);
  }

  // ---- the drawing
  // one has come: what is drawn already, a thing at a time (each its own records: the arena holds one's arrays), from i on; the next, or -1: that was the last
  int catchUp(int i) {
    const int nn = s->n * s->n, all = nn + qn * qm; for (; i < all; i++) { if (i < nn) { if (s->p[i].shown != FINE) continue; L->begin(); land::fine(*L, i, c[i].cliff && cliffs, c[i].b[FINE - 1]); return i + 1; } i32 m[SIDE * SIDE]; const int n = members(i - nn, m); if (!n) continue; L->begin(); lay(i - nn, m, n); return i + 1; }
    L->begin(); layHems(); return -1;
  }
  // it goes: what it held is drawn from now on, for the next one in the same World
  void leave() { if (!L) return; land::Land& l = *L; L = 0; for (int i = 0; i < l.held.n; i++) if (s->p[l.held.p[i]].shown) mark(l.held.p[i], s->p[l.held.p[i]].shown); l.held.n = 0; }
  // a frame of it (land.h frame), and the first drawings that are in
  void frame(bool on, int paving) { const int n = L->frame(on, paving); for (int i = 0; i < n; i++) { const int k = L->marks.p[i]; if (s->p[k].shown) mark(k, s->p[k].shown); } }

  // ---- the water that is drawn: a piece by its number (a chunk's own, then the squares'), which time it is (0: none), its blocks
  int waters() const { return s->n * s->n + qn * qm; }
  u32 wet(int i) const { const int nn = s->n * s->n; return i < nn ? c[i].wet : q[i - nn].wet; }
  int waterOf(int i, const u8* const*& B, bool& cliff) const { const int nn = s->n * s->n; cliff = i < nn && c[i].cliff; B = i < nn ? (const u8* const*)&c[i].b[FINE - 1] : q[i - nn].of.p; return i < nn ? 1 : q[i - nn].of.n; }

  void end() {
    const int nn = s->n * s->n; for (int k = 0; k < nn; k++) { for (u8* b : c[k].b) hfree(b); for (const Hem& h : c[k].hem) hfree(h.v); } for (int i = 0; i < qn * qm; i++) { for (int k = 0; k < q[i].gone.n; k++) hfree(q[i].gone.p[k]); hfree(q[i].gone.p); hfree(q[i].of.p); }
    if (lin) lin->end(); hfree(c); hfree(q); hfree(dirty.p); hfree(wants.p); hfree(pts.p); hfree(this);
  }
};
// ---- what the page calls (src/layout/chunksK.js). Those that answer 1 leave records on the pen
EX(chNew) Chunks* chNew(Stream* s, int lit) { Chunks* C = (Chunks*)halloc(sizeof(Chunks)); memset((void*)C, 0, sizeof *C); C->open(s, lit); return C; }
EX(chFree) void chFree(Chunks* C) { C->end(); }
// the place's materials are made: rail: 4 bytes each of the sleepers and the steel (lining.h); cliffs: a chunk with cliff detail has a ground of its own
EX(chOpen) void chOpen(Chunks* C, const u8* rail, int cliffs) { C->cliffs = (u8)cliffs; if (C->lin) C->lin->end(); C->lin = (Lining*)halloc(sizeof(Lining)); memset((void*)C->lin, 0, sizeof(Lining)); memcpy(C->lin->rail, rail, 8); }
EX(chLining) Lining* chLining(Chunks* C) { return C->lin; }
EX(chPut) void chPut(Chunks* C, int k, int lv, u8* b, int cliff) { C->put(k, lv, b, cliff); C->s->p[k].have |= lv; C->s->dirty = 1; }
EX(chWorks) void chWorks(Chunks* C, int k, const u8* tail, const double* ground, int walls) { C->works(k, tail, ground, walls); }
EX(chShow) int chShow(Chunks* C, int k, int lv, int other, int hold, int fade) { return C->show(k, lv, other, hold, fade); }
EX(chShown) int chShown(Chunks* C, int k) { return C->s->p[k].shown; }
EX(chDrop) int chDrop(Chunks* C, int k) { return C->drop(k); }
EX(chBusy) int chBusy(Chunks* C) { return C->dirty.n + C->hemDue; } // (squares and skirts to be laid together)
EX(chDue) int chDue(Chunks* C, double now) { return C->due(now); }
EX(chJoin) int chJoin(Chunks* C, int square, double now) { return C->join(square, now); }
EX(chHemsDue) int chHemsDue(Chunks* C, double now) { return C->hemsDue(now); }
EX(chHems) int chHems(Chunks* C, double now) { return C->hems(now); }
EX(chWants) int chWants(Chunks* C) { return C->pts.n / 2; } // (the points it wants today's height at: chAt, x and z each)
EX(chAt) const double* chAt(Chunks* C) { return C->pts.p; }
EX(chTold) void chTold(Chunks* C, const double* T) { C->told(T); }
EX(chMeet) void chMeet(Chunks* C, land::Land* L) { C->L = L; }
EX(chCatch) int chCatch(Chunks* C, int i) { return C->catchUp(i); }
EX(chLeave) void chLeave(Chunks* C) { C->leave(); }
EX(chFrame) void chFrame(Chunks* C, int on, int paving) { C->frame(on, paving); }
EX(chSent) void chSent() { if (aUsed() > 4u << 20) atrim(); } // (the records are read: a big one's room isn't kept)
EX(chCount) int chCount(Chunks* C) { return C->drawn; }
}

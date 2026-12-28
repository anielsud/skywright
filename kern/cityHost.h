// What New York's buildings (cityStream.h) ask of what is round them: their jobs carried to the workers and their answers read (crew.h), the ground they stand on, and their boxes put among what is solid (solids.h).
//   refused   a job that can't be done is told of once, in words (Stream.why; the page: csSaid), and stops the workers
#pragma once
#include "placeSkyline.h"
namespace game { namespace citystream {
static void refused(Stream& S, int n) {
  char w[200]; crew::whyOf(n, w, 200); int k = 0; const auto add = [&](const char* s) { while (*s && k < 299) S.why[k++] = *s++; }; add("[city] "); add(w); S.why[k] = 0; S.said = false;
}
static int carry(Stream& S, int n, int worker, int kind, const u8* b, u32 nb, const crew::Sent* x, int nx) {
  crew::Post o = {worker, n, kind, S.id, (uptr)b, nb, (uptr)x, (uptr)nx}; const int e = crew::post(o); if (worker >= 0) return 0; if (e != ::JOB_DONE && n) refused(S, n); return e;
}
// (crew.h: an answer, or a worker lost: the rest is done in place from then on)
static void told(void* self, int n, int end) {
  Stream& S = *(Stream*)self; if (!n) { S.stop(true); return; } int k = 0; while (k < S.jobs.n && (S.jobs.p[k].on == Stream::HERE_ || S.jobs.p[k].n != n)) k++; if (k == S.jobs.n) { crew::drop(n); return; }
  if (end != ::JOB_DONE) refused(S, n); S.back(n, end, p_clock());
}
// ---- is the ground in over each box
static void groundIn(const double* B, int n, u8* in) { crew::There t(&NOWHERE); /* (the session's place: the camera the squares come by is there; a World's own only shares what is in, squareShare) */ for (int k = 0; k < n; k++, B += 4) in[k] = !MAP.on || squares::inAll(B[0], B[1], B[2], B[3]); }
// ---- its boxes among the solids: the answer's list of them in one copy, read there (solids.h Reply); those of its buildings that were damaged before, as they were left. Their numbers: Solids.out
static const i32* solidsIn(Stream& S, int n, int tape, int tl, i32 buf, i32 at, i32 len, const i32* masks, int nm, const i32* tiles, int nt) {
  static constexpr int NAMES = 6, OWN = 7; static const u8 KEYS[OWN] = {0, 5, 6, 6, 7, 4, 4}; (void)tl; /* (kern/cityOut.h: the names in an answer before its tiles', the lists before a box's own, how many keys each has) */
  i32 *codes = azero<i32>((u32)(NAMES + nt) + 1), *own = anew<i32>((u32)(NAMES + nt) + 1); u16* wide = anew<u16>((u32)(OWN + nm) + 1); for (int k = 0; k < NAMES; k++) own[k] = -1; for (int k = 0; k < nt; k++) { const Tile& t = S.t[tiles[k]]; codes[NAMES + k] = ((t.i + 16384) << 15) + t.j + 16384; own[NAMES + k] = tiles[k]; }
  for (int k = 0; k < OWN; k++) wide[k] = KEYS[k]; bool again = false; for (int k = 0; k < nm; k++) { wide[OWN + k] = (u16)__builtin_popcount((u32)masks[k]); again = again || masks[k] & 1024; } /* (1024: cityBuild.h O_re) */
  int slot = 0; { AtHome h; double* a = (double*)halloc((u32)len * 8 + 8); crew::read(n, buf, (u32)at, (u32)len * 8, a); while (slot < S.so->told.n && S.so->told.p[slot].a) slot++; if (S.so->take(a, slot, codes, wide, masks, OWN, OWN + nm, nm, tape, own, NAMES + nt) < 0) __builtin_trap(); }
  i32* const o = anew<i32>((u32)S.so->out.n + 1); memcpy(o, S.so->out.p, (u32)S.so->out.n * 4); if (again && HITS.wreck) wrBack(HITS.wreck, S.so, slot); return o;
}
static void unbox(Stream& S, int k) { AtHome h; S.so->drop(((S.t[k].i + 16384) << 15) + S.t[k].j + 16384); }
} }
EX(csSaid) const char* csSaid(game::citystream::Stream* S) { if (S->said || !S->why[0]) return 0; S->said = true; return S->why; } // (a job refused since this was last asked: why; 0: none)

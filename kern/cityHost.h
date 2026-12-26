// What New York's buildings (cityStream.h) ask of what is round them: their jobs carried to the workers and their answers read (crew.h), the ground they stand on, the files of the old streets some still stand
// back from, and their boxes put among what is solid (solids.h).
//   heights   a worker whose own ground hasn't got a point's asks (JOB_ASKS), and so does what is done in place: they are looked up in the World, and the job is sent again with all it has had
//   refused   a job that can't be done is told of once, in words (Stream.why; the page: csSaid): a stored file that isn't this game's leaves its building out, anything else stops the workers
#pragma once
#include "placeSkyline.h"
namespace game { namespace citystream {
static void refused(Stream& S, int n, int end) {
  char w[200]; crew::whyOf(n, w, 200); int k = 0; const auto add = [&](const char* s) { while (*s && k < 299) S.why[k++] = *s++; }; if (end == ::JOB_CANT) { add("assets/real/"); add(S.P->id); add("/setbacks.bin.gz was not made for this game: "); } else add("[city] "); add(w); S.why[k] = 0; S.said = false;
}
// the heights job n asks for, on the end of all it has had: a: the points as they were asked, h: their heights
static void heightsOf(int n, Row<double>& a, Row<double>& h) {
  const int m = crew::size(n, 0) / 8, at = a.n; for (int k = 0; k < m; k++) a.push(0); crew::read(n, 0, 0, (u32)m * 8, a.p + at);
  for (int k = at; k + 2 < a.n; k += 3) { const double x = a.p[k], z = a.p[k + 1]; double y; int kind; if ((int)a.p[k + 2] == (int)::ASK_LAID) { if (!laidAt(x, z, y, kind)) y = NONE_H; } else y = gridAt(x, z); h.push(y); }
}
static int carry(Stream& S, int n, int worker, int kind, const u8* b, u32 nb, const crew::Sent* x, int nx) {
  crew::Post o = {worker, n, kind, S.id, (uptr)b, nb, (uptr)x, (uptr)nx}; int e = crew::post(o); if (worker >= 0) return 0; Row<double> a = {}, h = {};
  while (e == ::JOB_ASKS && n) { heightsOf(n, a, h); const crew::Sent y[2] = {{(uptr)a.p, (uptr)a.n * 8, 0, 0}, {(uptr)h.p, (uptr)h.n * 8, 0, 0}}; o.x = (uptr)y; o.nx = 2; crew::drop(n); e = crew::post(o); } hfree(a.p); hfree(h.p); if (e > ::JOB_ASKS && n) refused(S, n, e); return e;
}
// (crew.h: an answer, or a worker lost: the rest is done in place from then on)
static void told(void* self, int n, int end) {
  Stream& S = *(Stream*)self; if (!n) { S.stop(true); return; } int k = 0; while (k < S.jobs.n && (S.jobs.p[k].on == Stream::HERE_ || S.jobs.p[k].n != n)) k++; if (k == S.jobs.n) { crew::drop(n); return; }
  if (end != ::JOB_ASKS) { if (end > ::JOB_ASKS) refused(S, n, end); S.back(n, end, p_clock()); return; }
  Job& j = S.jobs.p[k]; if (!j.asked) { j.asked = (Row<double>*)halloc(2 * sizeof(Row<double>)); memset((void*)j.asked, 0, 2 * sizeof(Row<double>)); } Row<double>*L = j.asked; heightsOf(n, L[0], L[1]); crew::drop(n);
  const crew::Sent y[2] = {{(uptr)L[0].p, (uptr)L[0].n * 8, 0, 0}, {(uptr)L[1].p, (uptr)L[1].n * 8, 0, 0}}; crew::post({j.on, n, j.kind, S.id, (uptr)j.b, j.nb, (uptr)y, 2});
}
// ---- the ground: do they stand on a finished surface; the marina's patch (8 numbers), none of theirs on it: 2 there is one
static int siteOf(const Stream& S, double* to) { if (S.patched) memcpy(to, S.patch, 64); const Laying* L = theLaying(); return (S.fitted || (L && L->placing) ? 1 : 0) | (S.patched ? 2 : 0); }
// is the ground in over each box; the first so many are wanted next
static void groundIn(const double* B, int n, int first, u8* in) { Laying* L = theLaying(); crew::There t(&NOWHERE); /* (the layout is this World's; then the session's place: the camera the squares come by is there; a World's own only shares what is in, squareShare) */ if (L) L->need(B, n < first ? n : first); for (int k = 0; k < n; k++, B += 4) in[k] = L ? L->readyIn(B[0], B[1], B[2], B[3]) : !MAP.on || squares::inAll(B[0], B[1], B[2], B[3]); }
static double rawAt(const Stream& S, double x, double z) { return nature::pdRaw(&S.P->land, x, z); }
// ---- a chunk of the old layout, for its streets' lines: a file under a number of its own (placeFiles.h ldFile): 2, the city's, the chunk's
static void stripAsk(const Stream& S, int k) { char p[260]; int n = 0; const auto add = [&](const char* s, u32 m) { for (u32 i = 0; i < m && n < 259; i++) p[n++] = s[i]; }; const auto& f = S.file->index.chunks.p[k].f; add("assets/real/", 12); u32 m = 0; while (S.P->id[m]) { m++; asm volatile(""); } add(S.P->id, m); add("/layout/", 8); add((const char*)f.p, f.n); p[n] = 0; Aside s; fileAsk(2u << 30 | (u32)S.id << 16 | (u32)k, p, 0.5); }
static void stripCame(u32 id, int state, u8* b, u32 n) {
  Stream* S = 0; for (int k = 0; k < skylines().n; k++) if (skylines().p[k]->id == (i32)(id >> 16 & 0x3fff)) S = skylines().p[k]->S; const int k = (int)(id & 0xffff); if (!S || S->over || k >= S->nStrip || S->strip[k].state != 1) { AtHome h; hfree(b); return; }
  crew::There t(S->at); u8* z = 0; u32 m = 0; { AtHome h; ::Packed f; if (state) hfree(b); else if (f.open(b, n, false) && f.all()) { m = f.size; z = f.taken(); } else f.free(); } double h[5] = {}; u32 hl = 0; if (z && m > 4) { memcpy(&hl, z, 4); if (hl < m - 4) { ::Json J(z + 4, hl); J.obj([&](::Json::Str q) { static const char* const N[5] = {"runs", "sp", "st", "x0", "z0"}; for (int e = 0; e < 5; e++) if (q.is(N[e])) { h[e] = J.num(); return; } J.skip(); }); } else hl = 0; }
  if (!hl) S->broken = true; S->chunkIn(k, hl ? z : 0, (int)(4 + hl), (int)h[0], (int)h[1], (int)h[2], h[3], h[4]); { AtHome a; hfree(z); }
}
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

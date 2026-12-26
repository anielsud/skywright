// The ground's module (src/groundK.js calls it): many heights a call; and what's laid on it, a road tile's meshes a call
// (src/roadWork.js): here, so that they read the one copy of the ground a thread has.
// in: build.cpp (the stream workers') and game.cpp (the page's)
#include "mem.h"
#include "ground.h"
#include "squaresAsk.h"
#include "weld.h"
#include "earcut.h"
#include "roads.h"
EX(groundAt) Ground* groundAt() { return &GND; }
EX(groundForget) void groundForget() { GND.nch = 0; GND.li = 1e300; GND.last = 0; }
// all of it out, for another place's (its arrays are the caller's to free: src/groundK.js)
EX(groundDrop) void groundDrop() { if (Roads* R = GND.rs) { hfree(R->jb); hfree(R->jk); hfree(R->js); hfree(R); } for (int q = 0; q < GND.nch; q++) if (GND.ch[q]) { hfree(GND.ch[q]); GND.ch[q] = 0; } GND.rs = 0; GND.N = 0; GND.H = GND.Hh = GND.L = GND.t = 0; groundForget(); squares::forget(); }
// d: half, step, hStep, lsize, cst; n: N, hR, cR; the grids (0: none)
EX(groundSet) void groundSet(const double* d, const i32* n, const float* H, const float* Hh, const float* L, const float* t) { GND.half = d[0]; GND.step = d[1]; GND.hStep = d[2]; GND.lsize = d[3]; GND.cst = d[4]; GND.N = n[0]; GND.hR = n[1]; GND.cR = n[2]; GND.H = H; GND.Hh = Hh; GND.L = L; GND.t = t; GND.rs = 0; groundForget(); }
// the road index; jd: the boxes' numbers (JBox.bb, y; then its polygon, edge heights, points, their heights), jn: theirs
// (flat, nb, nt, nv), jo: open edges a byte each, jt: triangles; ck, cl: cells and boxes, a pair an entry, in cell order
EX(roadsSet) void roadsSet(const double* d, const i32* n, const float* seg, const i32* start, const i32* ids, const u8* cs, const u8* sf, const double* jd, const i32* jn, const u8* jo, const i32* jt, const i32* ck, i32* cl) {
  Roads* R = (Roads*)halloc(sizeof(Roads)); memset(R, 0, sizeof(Roads)); R->half = d[0]; R->S = d[1]; R->cell = d[2]; R->B = d[3]; R->nC = n[0]; R->njb = n[1]; R->seg = seg; R->start = start; R->ids = ids; R->cs = cs; R->sf = sf;
  R->jb = (JBox*)halloc((n[1] + 1) * sizeof(JBox));
  for (int b = 0; b < n[1]; b++, jn += 4) { JBox& B = R->jb[b]; for (int k = 0; k < 4; k++) B.bb[k] = jd[k]; B.y = jd[4]; jd += 5; B.flat = jn[0]; B.nb = jn[1]; B.nt = jn[2]; B.box = jd; jd += B.nb * 2; B.ey = jd; jd += B.nb; B.vtx = jd; jd += jn[3] * 2; B.hy = jd; jd += jn[3]; B.open = jo; jo += B.nb; B.tris = jt; jt += B.nt; }
  int e = n[2], cells = 0; for (int i = 0; i < e; i++) if (!i || ck[i] != ck[i - 1]) cells++;
  if (cells) { u32 m = 16; while (m < (u32)cells * 2) m *= 2; R->jm = m; R->jk = (i32*)halloc(m * 4); R->js = (i32*)halloc(m * 8); R->jl = cl; memset(R->jk, 0xff, m * 4);
    for (int i = 0; i < e;) { int j = i; while (j < e && ck[j] == ck[i]) j++; u32 h = ((u32)ck[i] * 2654435761u) & (m - 1); while (R->jk[h] >= 0) h = (h + 1) & (m - 1); R->jk[h] = ck[i]; R->js[h * 2] = i; R->js[h * 2 + 1] = j; i = j; } }
  GND.rs = R;
}
// a chunk in (its arrays already in the heap), in the table's place q (the count: at least q + 1)
EX(chunkSet) void chunkSet(int q, int ix, int iz, double x0, double z0, int nc, const float* pos, const float* phys, const u32* idx, const u32* start, const u32* list, const u8* tk) {
  Chunk* C = (Chunk*)halloc(sizeof(Chunk)); *C = {x0, z0, nc, 0, -1, 0, pos, phys, idx, start, list, tk}; if (q >= GND.nch) GND.nch = q + 1; GND.cix[q] = ix; GND.ciz[q] = iz; GND.ch[q] = C; GND.li = 1e300; }
EX(chunkOut) void chunkOut(int q) { if (GND.ch[q]) hfree(GND.ch[q]); GND.ch[q] = 0; GND.cix[q] = GND.ciz[q] = 0x7fffffff; GND.li = 1e300; }
// n points (x, z pairs) -> their heights; mode 0 sampleGrid, 1 sampleToday, 2 meshH, 3 sampleCoarse. NaN: none here
EX(heights) void heights(const double* P, int n, double* o, int mode) {
  if (mode == 0) for (int k = 0; k < n; k++) o[k] = sampleGrid(GND, P[k * 2], P[k * 2 + 1]);
  else if (mode == 1) for (int k = 0; k < n; k++) o[k] = sampleToday(GND, P[k * 2], P[k * 2 + 1]);
  else if (mode == 2) for (int k = 0; k < n; k++) o[k] = meshH(GND, P[k * 2], P[k * 2 + 1]);
  else for (int k = 0; k < n; k++) o[k] = sampleCoarse(GND, P[k * 2], P[k * 2 + 1]);
}

// a job of the roads (0 the network, 1 a tile, 2 a square's railways): its arrays, their lengths, whether this module has the
// ground. 0: made; 1: it needs heights or chunks (askAt) and is to be run again with them
static int roadRun(int kind, const iptr* p, const i32* n, int g) { AP = p; AL = n; memset(RO, 0, sizeof RO); GND.li = 1e300; askNew = {}; needCh = {}; if (kind == 0) netJob(); else if (kind == 1) tileJob(GND, g); else railJob(GND, g); out(0, askNew.p, askNew.n); out(127, needCh.p, needCh.n); return askNew.n || needCh.n; }
EX(roadJob) int roadJob(int kind, const iptr* p, const i32* n, int g) { atHome = false; return roadRun(kind, p, n, g); }
EX(roadOut) iptr* roadOut() { return RO; }
// the same of a job that came as a block (0, 1); kp, kh: the nk heights answered so far, ab: the nab chunks not here. Then its answer, to be copied out as one (PK)
EX(roadBlock) int roadBlock(int kind, const u8* B, const double* kp, const double* kh, int nk, const double* ab, int nab, int g) {
  iptr* P = azero<iptr>(20); i32* N = azero<i32>(20); for (int q = 0; q < 16; q++) { P[q] = (iptr)inBlock<u8>(B, q); N[q] = countIn(B, q); } P[16] = (iptr)kp; N[16] = nk * 3; P[17] = (iptr)kh; N[17] = nk; P[18] = (iptr)ab; N[18] = nab; atHome = false; return roadRun(kind, P, N, g); }
EX(roadPacked) const void* roadPacked(int kind) { packAnswer(kind); return &PK; }
#ifndef IN_GAME
#include "woods.h"
#endif

// A place's stored roads (assets/real/<id>/net.bin.gz, tools/bake/network.mjs encodeNet) opened: unpacked, checked, and made into the columns everything here reads (net.h), which stay for the
// World's life. The page's own columns are views of them (src/netCols.js), and it reads the rest of the header itself (text).
//   the file: u32 header length, JSON header { key (its stamp, src/stamps.js), v, R roads, P points, J junction points, props (each distinct set of a road's plain values), extra, stats }, then, each
//   padded to 4 bytes: per road its points, its junction points, its props (u32 x 3), which arrays it has (u8: 1 bridge, 2 span, 4 tube, 8 ground, 16 wet, 32 junctions); per point x, y, z and
//   the natural ground, a column each (net.h column), its flags (1 bridge, 2 span, 4 tube), how wet; the junction points: which of the road's, the node (i32 x 2)
#pragma once
#include "net.h"
#include "json.h"
#include "packed.h"
struct NetFile { i32 R, P, J, props; const u8* text; i32 len; i32 *start, *jStart; double *x, *y, *z; float* t; u8 *pf, *we, *rf, *any; i32 *jj, *pi; double* bb; u8* lay; Prop* pr; }; // (as src/netK.js reads it: numbers and places, 4 bytes each)
static inline NetFile& nFile(); static inline const char*& nBad();
#define NF nFile()
#define netBad nBad()
EX(netFile) const NetFile* netFile() { return &NF; } // (this place's, once it is opened)
EX(netWhy) const char* netWhy() { return netBad; }
// (a road's plain values as numbers: its pavement and how far its tarmac lies over the ground by its kind, roadgrade.js PAVE, junctions.js TARMAC_LIFT)
static Prop propOf(Json& J) {
  double w = __builtin_nan(""), rank = w, one = 0, surf = 0; bool minor = false, baked = false, tunnel = false, closed = false; Json::Str kind = {0, 0};
  const auto truth = [&] { const char c = J.at(); if (c == 't' || c == 'f') return J.yes(); if (c == 'n') { J.null(); return false; } if (c == '"') return J.str().n > 0; return J.num() != 0; };
  J.obj([&](Json::Str k) {
    if (k.is("width")) w = J.num(); else if (k.is("rank")) { if (!J.null()) rank = J.num(); } else if (k.is("oneway")) { const char c = J.at(); if (c == 't' || c == 'f') one = J.yes(); else if (!J.null()) one = J.num(); } else if (k.is("surf")) { if (!J.null()) surf = J.num(); }
    else if (k.is("kind")) { if (!J.null()) kind = J.str(); } else if (k.is("minor")) minor = truth(); else if (k.is("baked")) baked = truth(); else if (k.is("tunnel")) tunnel = truth(); else if (k.is("closed")) closed = truth(); else J.skip(); });
  const bool hw = kind.is("highway"), mn = kind.is("main"), st = kind.is("street"), rail = kind.is("rail"); if (!(surf >= 0 && surf < 4)) J.fail();
  const int f = (minor ? P_MINOR : 0) | (baked || tunnel || rail || closed ? P_NOBOX : 0) | (hw ? P_HIGHWAY : 0) | (baked ? P_BAKED : 0) | (closed ? P_CLOSED : 0) | (mn ? P_MAIN : 0) | (st ? P_STREET : 0) | (rail ? P_RAIL : 0) | (tunnel ? P_TUNNEL : 0) | (J.bad ? 0 : (int)surf << 9);
  return {w, rank, mn ? 4.5 : 3.5, hw ? 0.08 : mn ? 0.06 : 0.04, (double)f, one};
}
// file: n bytes (fileRoom's), this one's now. Its record, or 0 (netWhy): nothing of it is used unless all of it is right
EX(netOpen) const NetFile* netOpen(u8* file, u32 n) {
  Packed F; const auto no = [&](const char* s) { netBad = s; F.free(); return (const NetFile*)0; }; if (!F.open(file, n) || !F.all() || F.size < 8) return no("damaged or cut short");
  const u32 hl = Packed::word(F.out); if (hl > F.size - 4 || (hl & 3)) return no("damaged"); double v = -1, R = -1, P = -1, Jn = -1; i32 props = 0; bool key = false; const u8* list = 0;
  Json A(F.out + 4, hl); A.obj([&](Json::Str k) { if (k.is("v")) v = A.num(); else if (k.is("R")) R = A.num(); else if (k.is("P")) P = A.num(); else if (k.is("J")) Jn = A.num(); else if (k.is("key")) { key = true; A.skip(); } else if (k.is("props")) { A.at(); list = A.p; A.arr([&] { props++; A.skip(); }); } else A.skip(); });
  const auto whole = [](double a, double most) { return a >= 0 && a <= most && a == fl(a); }; if (!A.done() || !key || !list || !whole(R, 5e6) || !whole(P, 5e7) || !whole(Jn, 5e7)) return no("not a road network"); if (v != 1) return no("in another format than this game reads");
  const u32 r = (u32)R, p = (u32)P, j = (u32)Jn; const auto pad = [](u64 m) { return m + 3 & ~3ull; }; if (4 + (u64)hl + 12ull * r + pad(r) + 16ull * p + 2 * pad(p) + 8ull * j != F.size) return no("damaged");
  const u8* o = F.out + 4 + hl; const u32* rs = (const u32*)o; o += 12ull * r; const u8* rf = o; o += pad(r); const u8* planes = o; o += 16ull * p; const u8* pf = o; o += pad(p); const u8* we = o; o += pad(p); const i32* jj = (const i32*)o;
  { u64 np = 0, nj = 0; for (u32 k = 0; k < r; k++) { const u32 c = rs[k * 3], q = rf[k] & 32 ? rs[k * 3 + 1] : 0; if (rs[k * 3 + 2] >= (u32)props || c > p - np || q > j - nj) return no("damaged"); for (u32 i = 0; i < q; i++) if ((u32)jj[(nj + i) * 2] >= c || (u32)jj[(nj + i) * 2 + 1] > 50000000u) return no("damaged"); np += c; nj += q; } if (np != p || nj != j) return no("damaged"); }
  // (the columns asked for at once, one after another, sixteen bytes apart at the least)
  u64 at = 0; const auto part = [&](u64 bytes) { const u64 a = at; at += bytes + 15 & ~15ull; return a; }; const u64 a[16] = {part(4ull * (r + 1)), part(4ull * (r + 1)), part(8ull * p), part(8ull * p), part(8ull * p), part(4ull * p), part(p), part(p), part(r), part(r), part(8ull * j), part(4ull * r), part(32ull * r), part(r), part(sizeof(Prop) * (u64)props), part(hl)};
  u8* m = (u8*)halloc(at); NF = {(i32)r, (i32)p, (i32)j, props, m + a[15], (i32)hl, (i32*)(m + a[0]), (i32*)(m + a[1]), (double*)(m + a[2]), (double*)(m + a[3]), (double*)(m + a[4]), (float*)(m + a[5]), m + a[6], m + a[7], m + a[8], m + a[9], (i32*)(m + a[10]), (i32*)(m + a[11]), (double*)(m + a[12]), m + a[13], (Prop*)(m + a[14])};
  memcpy(m + a[15], F.out + 4, hl); memcpy(NF.pf, pf, p); memcpy(NF.we, we, p); memcpy(NF.rf, rf, r); memcpy(NF.jj, jj, 8ull * j); memset(NF.lay, 0, r);
  { Json B(list, (u32)(F.out + 4 + hl - list)); i32 k = 0; B.arr([&] { NF.pr[k++] = propOf(B); }); if (B.bad) { hfree(m); return no("a road's values are not as they should be"); } }
  { i32 s = 0, q = 0; for (u32 k = 0; k < r; k++) { NF.start[k] = s; NF.jStart[k] = q; s += (i32)rs[k * 3]; if (rf[k] & 32) q += (i32)rs[k * 3 + 1]; NF.pi[k] = (i32)rs[k * 3 + 2]; } NF.start[r] = s; NF.jStart[r] = q; }
  netSet(NF.R, NF.P, NF.start, NF.jStart, NF.jj, NF.pi, NF.x, NF.y, NF.z, NF.pf, NF.any, NF.pr, NF.bb, 0);
  column(planes, p, NF.start, 100, NF.x); column(planes + 4ull * p, p, NF.start, 1000, NF.y); column(planes + 8ull * p, p, NF.start, 100, NF.z); column(planes + 12ull * p, p, NF.start, 100, NF.t); // (steps of a centimetre; the height's a millimetre)
  F.free(); netScan(NF.any, NF.bb);
  // (a road that runs out of any place, or to no number: what is laid out by the roads' extent would have no end)
  bool far = false; for (u32 k = 0; k < r && !far; k++) { const double* b = NF.bb + k * 4; far = NF.start[k + 1] > NF.start[k] && !(b[0] >= -5e4 && b[1] <= 5e4 && b[2] >= -5e4 && b[3] <= 5e4); } for (i32 k = 0; k < props; k++) far = far || !(NF.pr[k].width >= 0 && NF.pr[k].width <= 200);
  if (far) { hfree(m); return no("a road lies outside any place"); } return &NF;
}

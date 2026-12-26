// The baked streets and their ground as the renderer gets them (kern/land.h draws them): a fine chunk's arrays as the worker made them, read where its block (chunkBlock.h) lies; the coarse
// ones of a square of chunks laid together; the skirts at the drawn area's edge. What is drawn when: chunks.h.
//   squares  a drawable's triangles are in the order of the ground's squares (125 m in a fine chunk, 250 m in a block: src/layout/gpuParts.js), neighbours
//            next to each other: the renderer draws those in view only, neighbours joined, so a chunk partly in view doesn't run every vertex
//            (42-53% of the layout's triangles were outside the frustum before, #642 cull2)
//   levels   a fine chunk's pavements and carriageway are lit per vertex, so near the camera their long triangles are cut to 6 m edges for the sheen of
//            a low sun; past NEAR_D m that is under a pixel. Both levels are in the index over the same vertices; a cut triangle stays in its
//            parent's square, so the switch leaves no gap and no overlap (#642 lod-far)
//   tarmac   two drawables: the triangles whose markings' numbers all fit in variables (road_low_marks_vlp_vl), and the rest, which read their records in the
//            pixel (road_low_marks_vl). On the Adreno the record path costs 15-19 ms a full screen even where no pixel takes it
#pragma once
#include "chunkBlock.h"
#include "land.h"
namespace land {
enum { OF_GROUND, OF_ALLEY, OF_GRAVEL, OF_PAVERS, OF_BALLAST, OF_CLIFF, OF_MARKS, OF_WALK, OF_TRACK, OF_SKIRT }; // (Land::street: whose skin; the first five are a surface's materials)
static const int GAP = 400; static const float NEAR_D = 300; static const int REC_W = 2040, REC_ROW = 102; // (records a row of a table: 20 texels each)
struct Lump { const void* ix; bool wide; int base; const Square* sq; int n; }; // (one chunk's: its indices, its first vertex in the whole, its squares)
static u32 morton(int x, int z) { u32 k = 0; for (int b = 0; b < 12; b++) k |= (u32)((x >> b) & 1) << (2 * b) | (u32)((z >> b) & 1) << (2 * b + 1); return k; }
// chunks' triangles laid together by their squares, over all of them, from `at` on; where it ends (a square is one chunk's: chunks are whole numbers of squares)
static int lay(const Lump* L, int n, u32* out, int at, Vec<Stretch>& pc) {
  struct Q { u32 key; i32 l, k; }; Vec<Q> q; int mx = 0x7fffffff, mz = mx; for (int l = 0; l < n; l++) for (int k = 0; k < L[l].n; k++) { const Square& s = L[l].sq[k]; if (s.x < mx) mx = s.x; if (s.z < mz) mz = s.z; }
  for (int l = 0; l < n; l++) for (int k = 0; k < L[l].n; k++) q.push({morton(L[l].sq[k].x - mx, L[l].sq[k].z - mz), l, k}); msort(q.p, q.n, [](const Q& a, const Q& b) { return a.key < b.key; });
  for (int i = 0; i < q.n; i++) { const Lump& e = L[q[i].l]; const Square& s = e.sq[q[i].k]; Stretch t = {(u32)at, (u32)s.count, {}}; memcpy(t.box, s.b, 24); pc.push(t); if (e.wide) { const u32* I = (const u32*)e.ix + s.from; for (int j = 0; j < s.count; j++) out[at++] = I[j] + (u32)e.base; } else { const u16* I = (const u16*)e.ix + s.from; for (int j = 0; j < s.count; j++) out[at++] = I[j] + (u32)e.base; } }
  return at;
}
static const void* narrow(const u32* ix, int n, int verts, bool& wide) { wide = verts > 65535; if (wide) return ix; u16* o = anew<u16>(n); for (int i = 0; i < n; i++) o[i] = (u16)ix[i]; return o; }

// The paving's rotation a corner, snapped: the baked mesh turns each triangle to its own nearest street, and streets a fraction of a degree apart turned
// the pattern (round the map's origin, 10 km off) by metres from one triangle to the next: every triangle showed as a facet. Angles within SNAP of one seen
// before take that one, so a block's ground has one pattern. SEEN: the session's, 0..90 degrees, a quarter turn the same: first the most used of the chunk that brought it
static const double SNAP = 6 * 3.141592653589793 / 180, QUARTER = 3.141592653589793 / 2; static const int BIN = 90; static Row<double> SEEN = {}; static void see(double a) { AtHome s; SEEN.push(a); }
static bool turnOf(double a, double& s) { for (int i = 0; i < SEEN.n; i++) { const double d = ab(a - SEEN.p[i]); if (lo(d, QUARTER - d) < SNAP) { s = SEEN.p[i]; return true; } } return false; }
static void snapAngles(float* ang, int n, const float* pos, const void* ix, int nix, bool wide) {
  double bins[BIN] = {}, s; auto at = [&](int i) { return wide ? ((const u32*)ix)[i] : ((const u16*)ix)[i]; }; auto bin = [](double a) { return (int)fl(a / QUARTER * BIN); };
  for (int t = 0; t + 2 < nix; t += 3) { const u32 a = at(t), b = at(t + 1), c = at(t + 2); const float *A = pos + a * 3, *B = pos + b * 3, *C = pos + c * 3; const int k = bin(ang[a]); bins[k < 0 ? 0 : k > BIN - 1 ? BIN - 1 : k] += ab(((double)B[0] - A[0]) * ((double)C[2] - A[2]) - ((double)C[0] - A[0]) * ((double)B[2] - A[2])); }
  int m = 0; for (int i = 1; i < BIN; i++) if (bins[i] > bins[m]) m = i;
  for (int i = 0; i < n; i++) if (bin(ang[i]) == m) { if (!turnOf(ang[i], s)) see(ang[i]); break; }
  float was = 0, to = 0; bool any = false; for (int i = 0; i < n; i++) { const float a = ang[i]; if (!any || a != was) { if (!turnOf(a, s)) see(s = a); was = a; to = (float)s; any = true; } ang[i] = to; }
}

struct Streets {
  Land& L; const u8* const* B; int nb, st, meshes; // (B: the chunks' blocks)
  void keep(u32 mesh) { L.g.p[st].mesh[meshes++] = mesh; }
  void put(int of, u32 mesh, const float* b, u32 from, u32 count, const Stretch* P, int n, int level = 0, int coat = -1) {
    Kit::How h; h.from = from; h.count = count; const int i = L.add(st, L.street[of], mesh, b, h, coat); const u32 d = L.p.p[i].id; /* (add() may move the row) */ if (level || n > 1) memcpy(L.parts(d, n, level ? NEAR_D : 0, P_CULL | (u32)level, GAP), P, (u32)n * sizeof(Stretch));
  }
  static void copy(const Square* q, int n, Vec<Stretch>& o) { for (int i = 0; i < n; i++) { Stretch t = {(u32)q[i].from, (u32)q[i].count, {}}; memcpy(t.box, q[i].b, 24); o.push(t); } }
  // a box as the renderer has it (a metre wider), what a piece's program is picked by too
  static Box around(const float* b, float* out) { const Box x = padded(b); for (int k = 0; k < 3; k++) { out[k] = x.c[k] - x.h[k]; out[k + 3] = x.c[k] + x.h[k]; } return x; }

  // the chunks that have something in a slot; one's array as it lies, or all of theirs end to end
  Vec<const u8*> with(int slot) const { Vec<const u8*> C; for (int b = 0; b < nb; b++) if (countIn(B[b], slot)) C.push(B[b]); return C; }
  static const float* all(const Vec<const u8*>& C, int slot) { if (C.n == 1) return inBlock<float>(C[0], slot); int n = 0; for (int c = 0; c < C.n; c++) n += countIn(C[c], slot); float *o = anew<float>(n), *w = o; for (int c = 0; c < C.n; c++) { const int k = countIn(C[c], slot); memcpy(w, inBlock<float>(C[c], slot), k * 4); w += k; } return o; }

  // the surface: ground, alleys, gravel, pavers, ballast: one mesh, a drawable a material
  void surface(bool cliff) {
    const Vec<const u8*> C = with(CB_GROUPS); const int n = C.n; if (!n) return; const float *pos = all(C, CB_POS), *nrm = all(C, CB_NRM), *ang = all(C, CB_ANG); const void* ix = inBlock<u32>(C[0], CB_IX); bool wide = true;
    int nv = 0, ni = 0; float b[6], pad[6]; nil(b); for (int c = 0; c < n; c++) { nv += countIn(C[c], CB_ANG); ni += countIn(C[c], CB_IX); grow(b, inBlock<float>(C[c], CB_BOX)); }
    struct Drawn { int of, from, count, a, n; }; Vec<Drawn> D; Vec<Stretch> P;
    if (n == 1) { const Group* G = inBlock<Group>(C[0], CB_GROUPS); const Square* S = inBlock<Square>(C[0], CB_SQUARES); for (int q = 0; q < countIn(C[0], CB_GROUPS); q++) { D.push({G[q].of, G[q].from, G[q].count, P.n, G[q].n}); copy(S, G[q].n, P); S += G[q].n; } }
    else { // (the chunks' triangles by material, one run of each for all of them)
      u32* out = anew<u32>(ni); int at = 0; for (int of = 0; of <= OF_BALLAST; of++) {
        Vec<Lump> T; int base = 0; for (int c = 0; c < n; c++) { const Group* G = inBlock<Group>(C[c], CB_GROUPS); const Square* S = inBlock<Square>(C[c], CB_SQUARES); for (int q = 0; q < countIn(C[c], CB_GROUPS); q++) { if (G[q].of == of) T.push({inBlock<u32>(C[c], CB_IX), true, base, S, G[q].n}); S += G[q].n; } base += countIn(C[c], CB_ANG); }
        if (!T.n) continue; const int a = P.n, e = lay(T.p, T.n, out, at, P); D.push({of, at, e - at, a, P.n - a}); at = e; }
      ni = at; ix = narrow(out, ni, nv, wide);
    }
    if (L.paveTex) { float* own = anew<float>(nv); memcpy(own, ang, nv * 4); snapAngles(own, nv, pos, ix, ni, wide); ang = own; } // (the block's own stay as they came)
    const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {CUSTOM0 + 1, 2, F32, 0, 0, 4}}; const Buf V[3] = {{pos, (u32)nv * 12}, {nrm, (u32)nv * 12}, {ang, (u32)nv * 4}};
    const Box x = around(b, pad); const u32 m = L.mesh(nv, A, 3, V, 3, ix, ni, x, wide ? 4 : 2); keep(m); for (int i = 0; i < D.n; i++) put(D[i].of == OF_GROUND && cliff ? OF_CLIFF : D[i].of, m, pad, (u32)D[i].from, (u32)D[i].count, P.p + D[i].a, D[i].n);
  }
  // the carriageway, the pavements or the tracks
  void part(int of) {
    const int s = CB_PARTS + (of - OF_MARKS) * CB_PART; const Vec<const u8*> C = with(s + PT_IX); const int n = C.n; if (!n) return; const bool marks = of == OF_MARKS; const float *pos = all(C, s + PT_POS), *nrm = all(C, s + PT_NRM), *a0 = all(C, s + PT_A0), *a1 = 0, *a2 = 0; if (!marks) { a1 = all(C, s + PT_A1); a2 = all(C, s + PT_A2); }
    const void* ix = inBlock<u8>(C[0], s + PT_IX); const float* table = marks ? inBlock<float>(C[0], s + PT_TABLE) : 0; const i32* I = inBlock<i32>(C[0], s + PT_INFO); bool wide = I[5], cut = I[4]; int tw = I[6], th = 0, nv = 0, ni = 0; float b[6], pad[6]; nil(b); Vec<Lump> T[4];
    for (int c = 0; c < n; c++) { const u8* K = C[c]; I = inBlock<i32>(K, s + PT_INFO); const Square* S = inBlock<Square>(K, s + PT_SQUARES); grow(b, inBlock<float>(K, s + PT_BOX)); th += I[7]; for (int q = 0; q < 4; q++) { T[q].push({inBlock<u8>(K, s + PT_IX), I[5] != 0, nv, S, I[q]}); S += I[q]; } nv += countIn(K, s + PT_POS) / 3; ni += countIn(K, s + PT_IX); }
    Vec<Stretch> P; int from[5]; // (the triangles that read their records, then the others: near, then far)
    if (n == 1) { for (int q = 0; q < 4; q++) { from[q] = P.n; copy(T[q][0].sq, T[q][0].n, P); } from[4] = P.n; }
    else {
      cut = false; u32* out = anew<u32>(ni); from[0] = 0; const int e = lay(T[0].p, n, out, 0, P); from[1] = P.n; ni = lay(T[1].p, n, out, e, P); from[2] = from[3] = from[4] = P.n; ix = narrow(out, ni, nv, wide);
      if (marks) { // (the tables stacked, each chunk's records past the rows before)
        float *rows = azero<float>(REC_W * 4 * th), *id = (float*)a0; int row = 0; for (int c = 0; c < n; c++) { const i32* J = inBlock<i32>(C[c], s + PT_INFO); const float* t = inBlock<float>(C[c], s + PT_TABLE); const int k = countIn(C[c], s + PT_A0); if (row) for (int i = 0; i < k; i++) id[i] += (float)(row * REC_ROW); id += k; for (int y = 0; y < J[7]; y++, t += J[6] * 4) memcpy(rows + (row + y) * REC_W * 4, t, (u32)J[6] * 16); row += J[7]; } table = rows; tw = REC_W; }
    }
    // (road_low_marks* require uv0 and uv1 only as interpolants their vertex stage writes before any use: declared over the normals, no memory)
    static const Attr M[5] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {CUSTOM0 + 1, 2, F32, 0, 0, 4}, {UV0, 1, F32 | 1, 0, 0, 12}, {UV1, 1, F32 | 1, 0, 0, 12}}, W[5] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0 + 1, 3, F32 | 2, 0, 0, 12}, {CUSTOM0 + 2, 4, F32 | 3, 0, 0, 16}};
    const Buf D[5] = {{pos, (u32)nv * 12}, {nrm, (u32)nv * 12}, {a0, (u32)nv * (marks ? 4 : 8)}, {a1, (u32)nv * 12}, {a2, (u32)nv * 16}}; const Box x = around(b, pad); const u32 m = L.mesh(nv, marks ? M : W, 5, D, marks ? 3 : 5, ix, ni, x, wide ? 4 : 2); keep(m); int coat[2] = {-1, -1};
    if (marks) {
      static const float NONE[4] = {0, 0, 0, 0}; if (tw < 1 || th < 1) { tw = th = 1; table = NONE; } const u32 t = L.texture(tw, th, RGBA32F); L.texels(t, tw, th, table, (u32)(tw * th) * 16); L.g.p[st].tex[0] = t;
      for (int k = 0; k < 2; k++) if (from[k + 1] > from[k] || from[k + 3] > from[k + 2]) coat[k] = L.make(L.street[of], k ? mat::road_low_marks_vlp_vl : mat::road_low_marks_vl, L.g.p[st].step, true, 0, 0, t);
    }
    for (int q = 0; q < 4; q++) { const int k = from[q + 1] - from[q]; if (!k) continue; const Stretch *a = P.p + from[q], *e = a + k - 1; put(of, m, pad, a->from, e->from + e->count - a->from, a, k, cut ? (q < 2 ? WITHIN : BEYOND) : 0, marks ? coat[q & 1] : -1); }
  }
  void every(bool cliff) { surface(cliff); part(OF_MARKS); part(OF_WALK); part(OF_TRACK); }
};
// a chunk drawn fine, from its block: what it had goes
static void fine(Land& L, int k, bool cliff, const u8* B) { if (L.fine[k] >= 0) L.free(L.fine[k]); Streets S = {L, &B, 1, L.set(SET_FINE, k), 0}; S.every(cliff); }
// a square (by its name) of the n coarse chunks `of`, or none: what was drawn of it before is drawn till what takes its place is ready
static void block(Land& L, int name, const i32* of, int n, const u8* const* B) {
  for (int i = 0; i < L.g.n; i++) { const Set& q = L.g.p[i]; if (q.used && q.kind == SET_BLOCK && !q.old && q.k == name) { if (q.ready) L.retire(i); else L.free(i); break; } }
  if (!n) return; Streets S = {L, B, n, L.set(SET_BLOCK, name), 0}; L.chunks(S.st, of, n); S.every(false);
}
// the skirts, all in one
static void skirts(Land& L, int nv, const float* pos, const float* nrm, const u32* ix, int ni) {
  if (L.skirt >= 0) L.free(L.skirt); L.skirt = -1; if (!nv) return; float b[6], pad[6]; Land::span(pos, nv, b);
  L.skirt = L.set(SET_OTHER, 0); const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{pos, (u32)nv * 12}, {nrm, (u32)nv * 12}}; bool wide; const void* o = narrow(ix, ni, nv, wide); const Box x = Streets::around(b, pad);
  const u32 m = L.g.p[L.skirt].mesh[0] = L.mesh(nv, A, 2, B, 2, o, ni, x, wide ? 4 : 2); L.add(L.skirt, L.street[OF_SKIRT], m, pad);
}
}

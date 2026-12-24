// The stored parts, as the vehicle build reads them: one table of fixed records (tools/models/table.mjs makes it) over the file's packed arrays. Nothing here is ever
// written to: a part in a vehicle is its nodes copied, its shapes the same ones. A shape is unpacked the first time it's wanted, and kept.
#pragma once
namespace model {
enum { K_GROUP, K_MESH, K_OBJECT, K_PANEL }; // (a node's kind)
enum { CASTS = 1, TAKES = 2, SHOWN = 4, EULER = 8 }; // (its shadow falls, shadows fall on it; EULER: it was put on by three angles)
struct Part { i32 id, tree[3]; }; // (a tree a detail)
struct Tree { i32 first, n; };
struct Node { i32 kind, up, name, shape, paint, paints, order, how, yes, says, nsays; }; // (up: what it's on, before it in the tree, -1 none; paints > 1: `paint` is where they start in the lists)
struct Place { double p[3], q[4], s[3]; };
struct Says { i32 tag, at, end; }; // (its numbers: from, to)
struct Shape { i32 a[4], ix, kind, round, spring; }; // (position, normal, uv, uv1, corners: which array; a round bar's two radii and height, a spring's length as made: where in the numbers; -1 none)
struct Paint { i32 shop, name, nargs, arg, own; };
struct Arg { double kind, v; };
struct Packed { i32 at, n, kind; };
struct Got { const float* a[4]; const void* ix; i32 nv, ni, w, asked; }; // (a shape unpacked; w: bytes a corner)
struct File {
  i32 np, nt, nn, nh, nr, nq, nl, ns, nc, nz, na; const Part* P; const Tree* T; const Node* N; const Place* H; const Says* R; const double* Q; const i32* L; const Shape* S; const Paint* C; const Arg* Z; const Packed* A;
  Got* got; const u8 *table;
  const Part* part(int word) const { for (int i = 0; i < np; i++) if (P[i].id == word) return P + i; return 0; }
};
static File F;
}
using namespace model;
// the table at p, to stay (page: room asked of the heap): 1, or 0: not one this knows
EX(modelOpen) int modelOpen(const u8* p) {
  const i32* h = (const i32*)p; if (h[0] != 0x314d4b53 || h[1] != 11) return 0; F.table = p; const auto at = [&](int k, i32& n) { n = h[2 + k * 2]; return p + h[3 + k * 2]; };
  F.P = (const Part*)at(0, F.np); F.T = (const Tree*)at(1, F.nt); F.N = (const Node*)at(2, F.nn); F.H = (const Place*)at(3, F.nh); F.R = (const Says*)at(4, F.nr); F.Q = (const double*)at(5, F.nq);
  F.L = (const i32*)at(6, F.nl); F.S = (const Shape*)at(7, F.ns); F.C = (const Paint*)at(8, F.nc); F.Z = (const Arg*)at(9, F.nz); F.A = (const Packed*)at(10, F.na);
  F.got = (Got*)halloc(F.ns * sizeof(Got)); memset(F.got, 0, F.ns * sizeof(Got)); return 1;
}
static const int WIDTH[6] = {4, 2, 4, 8, 1, 1};
struct Want { i32 array, at, bytes; };
struct Wants { i32 n; const Want* w; };
// what the page must fetch before part `word` can be made at a detail: the packed arrays of the shapes not unpacked yet, each once
EX(modelWants) const Wants* modelWants(int word, int detail) {
  Wants* o = anew<Wants>(1); Vec<Want> L; const Part* p = F.part(word); if (p) { const Tree& t = F.T[p->tree[detail]]; u8* seen = azero<u8>(F.na + 1);
    for (int i = t.first; i < t.first + t.n; i++) { const int k = F.N[i].shape; if (k < 0 || F.got[k].nv) continue; const Shape& s = F.S[k]; for (int c = 0; c < 5; c++) { const int a = c < 4 ? s.a[c] : s.ix; if (a >= 0 && !seen[a]) { seen[a] = 1; L.push({a, F.A[a].at, F.A[a].n * WIDTH[F.A[a].kind]}); } } } }
  o->n = L.n; o->w = L.p; return o;
}
// ...and they're here: bytes[k] of the k'th wanted. Its shapes unpacked
EX(modelGiven) void modelGiven(int word, int detail, const Want* w, const u8* const* bytes, int nw) {
  const Part* p = F.part(word); if (!p) return; const Tree& t = F.T[p->tree[detail]]; const void** made = azero<const void*>(F.na + 1);
  for (int k = 0; k < nw; k++) { const Packed& a = F.A[w[k].array]; u8* o = (u8*)halloc(w[k].bytes + 16); plait(bytes[k], a.n, WIDTH[a.kind], a.kind == 1 || a.kind == 2, o); made[w[k].array] = o; }
  for (int i = t.first; i < t.first + t.n; i++) { const int k = F.N[i].shape; if (k < 0) continue; Got& g = F.got[k]; if (g.nv) continue; const Shape& s = F.S[k]; for (int c = 0; c < 4; c++) if (s.a[c] >= 0) g.a[c] = (const float*)made[s.a[c]]; g.nv = F.A[s.a[0]].n / 3;
    if (s.ix >= 0) { g.ix = made[s.ix]; g.ni = F.A[s.ix].n; g.w = WIDTH[F.A[s.ix].kind]; } else g.ni = g.nv; }
}

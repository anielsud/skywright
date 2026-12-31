// The city as it is drawn (the layer src/gfx/layers/buildings.js hands on): town.h says what shows from where the camera is, horizon.h what of the far
// city; this makes it all in the renderer (kern/pen.h) and keeps it up to date. cityStream.h hands over what the workers built.
//   meshes    (Mass) buffers as the city's builder wrote them, sent within a budget a frame, then let go of here too; a mesh's drawables are made once
//             all of it is in. What is written into one after that (put: a tall group's far copies; flag: a building damaged) goes as runs. They
//             outlast the layer's drawables, as long as the city does: nothing here could make them again
//   rows      (TwRow, Form) a drawable each, of a part of its mesh. A cell's list has its plain triangles (roofs, walls above the ground floor) before
//             its composed ones (ground floors): two drawables, a program each (walls.h), with the same box, bounds and place in the order
//   pieces    a cell is ~500 m across, and drawn whole its far triangles shade pixels its near ones then cover: it comes in pieces (kern/cityTall.h) that
//             the renderer draws on their own, nearest first, within `split` m, and by what is in view beyond; far cells, far sets and the far city's by
//             what is in view
//   order     by the camera's distance to each box's nearest point (NEAR_FIRST), not Filament's own, by a coarse bucket of the distance to its middle:
//             the big cell the camera stands in drew after those beyond it, which shaded ~0.9 of the screen's pixels at street level for nothing. The
//             far city's aren't ranked: last, only where no building is (ranked, the box holding the camera drew first)
//   hidden    what a building hides: its boxes (Hider: inscribed in it) to the renderer, which tests each drawable's bounds against them; a damaged
//             building's don't count from its first blow on
//   mirror    what the water shows (waters.h reflect): below High a near cell by its far shape, in a drawable only that sees (mir), and none of the small things: relief, roofs' tanks
//   roofs     tanks, bulkheads: a drawable a kind and group or low tile, its instances in blocks of BLOCK m, the ones in view drawn
#pragma once
#include "walls.h"
#include "lamps.h"
#include "town.h"
#include "horizon.h"
namespace game {
enum Lay { L_CITY, L_FAR, L_UNIT, LAYS }; // (src/realCity.js MESHES)
struct Hider { double x, y, z, ux, uz, hl, hw, hh, r, a, b[7]; i32 ti, tj; u32 ord; i32 dk; }; // (dk: its building's record in city.bin; sent, its number: Nums)
static_assert(sizeof(Hider) == 152);
struct Mass { // a mesh
  u8 used, lay, wide, in, cut, carved, turned; i32 n, ni, buf, v, runs, late; u32 id; float box[6]; double s, x, z; u8 *data, *rank; i16* run; // (in: all of it is in the renderer; cut: some of it cut out by its atlas, or damaged; carved: by damage; turned: these changed; buf, v: how far it is sent; late: the far city's number for it, -1; s, x, z: metres a unit, where it stands; rank: which of two walls in one plane wins, a byte a vertex; run: its cull pieces)
  int width() const { return wide ? 4 : 2; }
};
struct Put { i32 mass, buf; u32 at, bytes; void* d; };
struct Parts { i32 n, w; u32* off; float* box; }; // (n buildings: the first index and how many, plain then composed (w 4), or of one list (w 2); a box each)
struct Form { // what a row's drawable is made of
  i32 mass, np, like, nb, nh, nInst, prog, prog2; u8 far, placed, tank, carved, given, plain; Parts P; double* bound; Hider* hide; float *rec, *ex; double x, z; float box[6]; u32 set, mir; Walled::Dress dress; // (np: how many of its indices are plain, first; like: the row whose bounds are its too, -1 its own; a far set's: its group; far: of a far list; plain: a near cell that has a far one; the rest a roof furniture's: its instances, their boxes and all of them's about (x, z))
};
struct Nums { i32 *k, *v; i32 m, n; // a record's number, from 1 in the order asked (the renderer keeps a list as long as the largest it was told)
  static u32 at(i32 x, int m) { return ((u32)x * 2654435761u >> 7) & (u32)(m - 1); }
  int of(i32 x) {
    if ((n + 1) * 2 > m) { const int M = m ? m * 2 : 1024; i32 *K = (i32*)halloc(M * 4), *V = (i32*)halloc(M * 4); memset(V, 0, M * 4); for (int q = 0; q < m; q++) if (v[q]) { u32 i = at(k[q], M); while (V[i]) i = (i + 1) & (u32)(M - 1); K[i] = k[q]; V[i] = v[q]; } hfree(k); hfree(v); k = K; v = V; m = M; }
    u32 i = at(x, m); while (v[i] && k[i] != x) i = (i + 1) & (u32)(m - 1); if (!v[i]) { k[i] = x; v[i] = ++n; } return v[i];
  }
};
static const Attr FAR_AT[3] = {{POSITION, 0, I16 | 3, 0, 0, 8}, {CUSTOM0, 1, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 2, U8 | 3, NORM, 0, 4}},
  UNIT_AT[6] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F32 | 1, 0, 0, 8}, {CUSTOM0, 3, U8 | 3, 0, 0, 4}, {CUSTOM0 + 1, 4, F32 | 1, 0, 0, 8}, {CUSTOM0 + 2, 5, U8 | 3, 0, 0, 4}};
struct LayOf { const Attr* A; i32 na, nb; }; static const LayOf LAY[LAYS] = {{CITY_AT, 7, 6}, {FAR_AT, 3, 3}, {UNIT_AT, 6, 6}};

struct City : Walled {
  enum { R_OCC = 0x0217, R_OCC_HIDE, R_OCC_TEST, R_OCC_LIVE, R_OCC_DEAD }; enum { RELIEF = 1, RANKED = 2 }; enum { S_CITY = 1, S_FAR = 2, S_FURN = 4, S_FARCITY = 8 };
  enum Stat { ST_MESHES, ST_DRAWS, ST_TWINS, ST_UPLOADS, ST_BYTES, ST_RUNS, ST_RUN_BYTES, STATS }; enum { FEW = 300, FEW_FAR = 1200, CELLS = 7, FAR_LATE = 7 }; // (FEW: parts this many triangles apart or less are joined in one draw; more on a far list, whose runs are shorter; CELLS: x 4 numbers a roof furniture record)
  static constexpr double BLOCK = 64;
  Town near; Horizon* far; Row<Mass> M; Row<Form> D; Row<Put> puts; Row<i32> up, made, redo, turned, farRow, hurt, live; Row<u32> bin[KINDS]; Nums nums;
  double grid[3], sink, split, occ[5], stat[STATS], mem[LAYS][5]; Photo photo, photoed[2]; Lit streets, litHad; u8* rows; i32 rowsAt; u32 rowsTo; u32 waiting, farMi, farMis[2], farSeen[3]; i32 mask, relief, ranked, blocks, caster, told_, healed; void (*feeder)(void*); void* feeds; // (streets: their lamps from afar, rows: the next of their picture, for rowsTo; feeder: what hands over the built meshes' data, a frame's worth: kern/cityStream.h; grid: the city's tiles, for what hides; waiting: bytes handed over and not sent; caster: its walls cast shadows on this tier; told_: how many of the hurt the renderer knows)

  // ---- meshes: made with no data yet; room: where the page puts it, buffer after buffer as LAY has them, the indices last
  int mass(int lay, int n, int ni, bool wide, bool cut, const float* b, double s, double x, double z) {
    int g = 0; while (g < M.n && M.p[g].used) g++; if (g == M.n) M.push(Mass()); Mass& m = M.p[g]; memset(&m, 0, sizeof m); m.used = 1; m.lay = (u8)lay; m.n = n; m.ni = ni; m.wide = wide; m.cut = cut; m.s = s; m.x = x; m.z = z; m.late = -1; memcpy(m.box, b, 24); return g;
  }
  static u32 stride(const Mass& m, int k) { return LAY[m.lay].A[k].stride; }
  static u32 bytes(const Mass& m) { u32 b = (u32)(m.ni * m.width()); for (int k = 0; k < LAY[m.lay].nb; k++) b += stride(m, k) * (u32)m.n; return b; }
  u8* room(int g) { Mass& m = M.p[g]; const u32 b = bytes(m); m.data = (u8*)halloc(b); waiting += b; up.push(g); return m.data; }
  void* put(int g, int buf, int first, u32 bytes) { const Mass& m = M.p[g]; puts.push({g, buf, (u32)first * (buf == INDEX ? (u32)m.width() : stride(m, buf)), bytes, halloc(bytes)}); return puts.p[puts.n - 1].d; }
  // the damage of vertices s .. s + n - 1 (walls.h DAMAGE): whether the mesh was all solid before; write: it has its data (else the page says it again)
  int flag(int g, int s, int n, int v, bool write) {
    Mass& m = M.p[g]; const bool first = v && !m.cut, hole = v > 0 && v < DMG_GONE && !m.carved; if (first) m.cut = 1; if (hole) m.carved = 1; if ((first || hole) && !m.turned) { m.turned = 1; turned.push(g); }
    if (write) { u8* d = (u8*)put(g, DAMAGE, s, (u32)n * 4); for (int i = 0; i < n; i++) { d[i * 4] = (u8)v; d[i * 4 + 1] = m.rank ? m.rank[s + i] : 0; d[i * 4 + 2] = d[i * 4 + 3] = 0; } } return first;
  }
  static void without(Row<i32>& r, int v) { int k = 0; for (int i = 0; i < r.n; i++) if (r.p[i] != v) r.p[k++] = r.p[i]; r.n = k; }
  // one gone, with its drawables
  void massOff(int g) {
    for (int i = 0; i < near.R.n; i++) if (near.R.p[i].used && D.p[i].mass == g) rowOff(i);
    Mass& m = M.p[g]; if (m.id) { bin[MESH].push(m.id); stat[ST_MESHES]--; } if (m.data) { waiting -= bytes(m); without(up, g); } if (m.turned) without(turned, g); int k = 0; for (int i = 0; i < puts.n; i++) if (puts.p[i].mass == g) hfree(puts.p[i].d); else puts.p[k++] = puts.p[i]; puts.n = k;
    hfree(m.data); hfree(m.rank); hfree(m.run); memset(&m, 0, sizeof m);
  }
  // ---- rows
  int row(int kind, int g, int base, int cap, int np, bool rel, const double* b) {
    const int i = near.row(kind, base, cap); while (D.n <= i) D.push(Form()); near.R.p[i].rel = rel; memcpy(near.R.p[i].box, b, 48); Form& d = D.p[i]; memset(&d, 0, sizeof d); d.mass = g; d.np = np < 0 ? 0 : np; d.like = -1; d.far = kind == TK_FAR || kind == TK_FA; d.given = 1; made.push(i); return i;
  }
  void rowOff(int i) {
    TwRow& r = near.R.p[i]; Form& d = D.p[i]; if (r.id) { if (d.set) bin[SET].push(d.set); if (d.mir) bin[DRAW].push(d.mir); bin[DRAW].push(r.id); if (r.tw) { bin[DRAW].push(r.tw); stat[ST_TWINS]--; } if (d.dress.mi) bin[MI].push(d.dress.mi); stat[ST_DRAWS]--; } else without(made, i);
    without(redo, i); bare(d); d.mass = -1; near.out(i);
  }
  static void bare(Form& d) { hfree(d.P.off); hfree(d.bound); hfree(d.hide); hfree(d.rec); d.P.off = 0; d.bound = 0; d.hide = 0; d.rec = d.ex = 0; }
  // its pieces; its bounds (n boxes in its mesh's own numbers, columns of it: a cell's one tower makes one box a tower over the whole cell); what it hides behind it
  void parts(int i, int n, int w, const u32* off, const float* box) { Parts& P = D.p[i].P; P.n = n; P.w = w; P.off = (u32*)halloc(n * (w * 4 + 24)); P.box = (float*)(P.off + n * w); memcpy(P.off, off, n * w * 4); memcpy(P.box, box, n * 24); }
  void bounds(int i, const double* b, int n) {
    Form& d = D.p[i]; const bool inst = near.R.p[i].kind == TK_FURN; const Mass& m = M.p[d.mass]; const double s = inst ? 1 : m.s, o[3] = {inst ? d.x : m.x, 0, inst ? d.z : m.z}; d.nb = n; d.bound = (double*)halloc(n * 48); for (int k = 0; k < n * 6; k++) d.bound[k] = b[k] * s + o[k % 3];
  }
  void hides(int i, const Hider* h, int n) { Form& d = D.p[i]; hfree(d.hide); d.nh = n; d.hide = (Hider*)halloc(n * sizeof(Hider)); memcpy(d.hide, h, n * sizeof(Hider)); for (int k = 0; k < n; k++) d.hide[k].dk = h[k].dk < 0 ? 0 : nums.of(h[k].dk); redo.push(i); }

  // ---- from where the camera is (town.h step), what the groups' far sets are of now, and what the far city needn't draw
  int step(double X, double Y, double Z, double fd, int fs) {
    const int did = near.step(X, Y, Z, fd, fs); if (!(did & 1)) return did; for (int o = 0; o < near.sets.n; o += 2 + near.sets.p[o + 1]) setOf(near.sets.p[o]);
    for (int o = 0; o < near.froms.n; o += 2) tellFar(near.froms.p[o]); return did;
  }
  void tellFar(int g) { const TwGroup& G = near.G.p[g]; if (far && G.hz >= 0) { far->from[G.hz] = (u8)G.from; far->look = 1; } }
  void setOf(int g) {
    double b[6] = {1e300, 1e300, 1e300, -1e300, -1e300, -1e300}; { const TwGroup& G = near.G.p[g]; for (int k = G.c0; k < G.c0 + G.nc; k++) if (near.C.p[k].inSet) { const double* q = near.R.p[near.C.p[k].near].box; for (int c = 0; c < 3; c++) { b[c] = lo(b[c], q[c]); b[c + 3] = hi(b[c + 3], q[c + 3]); } } }
    TwGroup& G = near.G.p[g]; if (G.fa < 0) { G.fa = row(TK_FA, D.p[G.row].mass, G.cb, G.cn, 0, false, b); near.vis(G.fa, G.one); } else memcpy(near.R.p[G.fa].box, b, 48); D.p[G.fa].like = g; without(redo, G.fa); redo.push(G.fa);
  }
  // a far set's cells, in its mesh's order (list: as they come); how many
  int cellsOf(int i, i32* L, bool list) const { const TwGroup& G = near.G.p[D.p[i].like]; int n = 0; for (int k = G.c0; k < G.c0 + G.nc; k++) if (near.C.p[k].inSet) { int q = n++; if (!list) for (; q && near.R.p[near.C.p[L[q - 1]].far].base > near.R.p[near.C.p[k].far].base; q--) L[q] = L[q - 1]; L[q] = k; } return n; }

  // ---- the far city (horizon.h)
  int farStep(double x, double z) {
    const int n = far->step(x, z); for (int k = 0; k < far->told.n; k++) { const int m = far->told.p[k]; const HzMesh& h = far->me.p[m]; const int i = farRow.p[m]; if (i < 0) continue; if (h.vis) near.range(i, h.a, h.n); near.vis(i, h.vis); } if (!n) farGone(); return n;
  }
  void farGone() { for (int k = 0; k < far->gone.n; k++) { i32& i = farRow.p[far->gone.p[k]]; if (i >= 0) massOff(D.p[i].mass); i = -1; } }
  void farMake() {
    const HzOut o = *far->make(); float b[6]; for (int k = 0; k < 6; k++) b[k] = (float)o.box[k]; const double s = 1 / HZ_Q, w[6] = {o.box[0] * s + o.x, o.box[1] * s, o.box[2] * s + o.z, o.box[3] * s + o.x, o.box[4] * s, o.box[5] * s + o.z};
    const int g = mass(L_FAR, o.nv, o.ni, o.wide, false, b, s, o.x, o.z); u8* p = room(g); const u32 v = (u32)o.nv; memcpy(p, (void*)o.P, v * 8); memcpy(p + v * 8, (void*)o.Cl, v * 4); memcpy(p + v * 12, (void*)o.Rf, v * 4); memcpy(p + v * 16, (void*)o.I, (u32)o.ni * (o.wide ? 4 : 2));
    Mass& m = M.p[g]; m.late = o.slot; m.runs = o.nrun; m.run = (i16*)halloc(o.nrun * 12); memcpy(m.run, (void*)o.run, o.nrun * 12); const int i = row(TK_FARCITY, g, 0, o.ni, 0, false, w); while (farRow.n <= o.slot) farRow.push(-1); farRow.p[o.slot] = i; farGone();
  }

  // ---- sent
  void upload(double budget) {
    int k = 0; for (; k < up.n && budget > 0; k++) {
      Mass& m = M.p[up.p[k]]; const LayOf& L = LAY[m.lay]; if (!m.id) { Box b = boxOf(m.box); for (float& h : b.h) h += 1; m.id = shell(m.n, L.A, L.na, L.nb, m.ni, m.wide ? 4 : 2, b); stat[ST_MESHES]++; double* e = mem[m.lay]; e[0]++; e[1] += m.n; e[2] += m.ni; e[4] += m.ni * m.width(); e[3] += bytes(m) - (u32)(m.ni * m.width()); }
      u32 at = 0; for (int q = 0; q < m.buf; q++) at += stride(m, q) * (u32)m.n;
      while (m.buf < L.nb && budget > 0) { const u32 s = stride(m, m.buf); const int n = (int)lo(m.n - m.v, hi(1, fl(budget / s))); fill(m.id, m.buf, (u32)m.v * s, m.data + at + (u32)m.v * s, (u32)n * s); budget -= n * (double)s; stat[ST_BYTES] += n * (double)s; m.v += n; if (m.v >= m.n) { at += s * (u32)m.n; m.buf++; m.v = 0; } }
      if (m.buf < L.nb || budget <= 0) break; const u32 b = (u32)(m.ni * m.width()); if (b) fill(m.id, INDEX, 0, m.data + at, b); budget -= b; stat[ST_BYTES] += b; stat[ST_UPLOADS]++; m.in = 1; spent.push(m.data); m.data = 0; waiting -= bytes(m); if (m.late >= 0 && far->me.p[m.late].used == 1) { far->me.p[m.late].in = 1; far->look = 1; }
    }
    if (k) { memmove(up.p, up.p + k, (up.n - k) * 4); up.n -= k; }
  }
  Row<void*> spent; // (read by the renderer with the frame's records: freed at the next)
  int program(const TwRow& r, const Form& d, const Mass& m, bool plain) const { return m.carved ? CARVED : r.kind == TK_GROUP ? (m.cut ? CUT : d.far ? WHOLE : EITHER) : d.far ? WHOLE : plain ? (m.cut ? CUT : PLAIN) : GROUND; }
  static bool plain(const TwRow& r, const Form& d) { return d.np == r.cap; }
  void at_(float* t, const TwRow& r, const Mass& m) const { memcpy(t, UNIT, 64); t[0] = t[5] = t[10] = (float)m.s; t[12] = (float)m.x; t[14] = (float)m.z; if (r.kind == TK_FARCITY) t[13] = (float)-sink; }
  void make(int i) {
    const TwRow r = near.R.p[i]; Form& d = D.p[i]; const Mass& m = M.p[d.mass]; How w; float t[16]; w.at = t; w.cast = caster; d.placed = 0; stat[ST_DRAWS]++; const bool lean = tier < 2; w.bits = lean && (r.rel || r.kind == TK_FURN || d.plain) ? 1 : 1 | 32; if (r.kind == TK_FURN) { roofs(i, r, d, m, w, t); return; }
    at_(t, r, m); const bool two = d.np > 0 && d.np < r.cap, city = r.kind == TK_FARCITY; if (city) w.order = order + FAR_LATE; w.from = (u32)(two ? r.base + d.np : r.base); w.count = (u32)(two ? r.cap - d.np : r.cap); d.prog = program(r, d, m, plain(r, d)); if (lean && r.kind == TK_FAR) { How q = w; q.bits = 8; q.cast = false; d.mir = draw(m.id, wall[d.prog].mi, q); } const u32 id = draw(m.id, city ? farMi : wall[d.prog].mi, w); u32 tw = 0; const int at = (int)w.from, cnt = (int)w.count;
    if (two) { w.from = (u32)r.base; w.count = (u32)d.np; d.prog2 = program(r, d, m, true); tw = draw(m.id, wall[d.prog2].mi, w); stat[ST_TWINS]++; } near.in(i, id, tw, at, cnt, two ? d.np : 0, 1); tested(i);
  }
  void roofs(int i, const TwRow& r, Form& d, const Mass& m, How& w, float* t) {
    const bool cut = d.tank || d.carved, light = tier < 2 && !d.carved; memcpy(t, UNIT, 64); t[12] = (float)d.x; t[14] = (float)d.z; d.dress = {}; d.dress.lean = light; d.dress.cut = cut ? 0.5f : 0.f;
    const u32 q = d.dress.mi = mi(light ? (tier ? (cut ? mat::furn_lean_cut_r : mat::furn_lean_r) : cut ? mat::furn_lean_cut : mat::furn_lean) : cut || tier < 2 ? mat::building_low_fdd : mat::building_low_f); if (light) tex(q, par::furn_lean::atlasA, pic[LEAN], LEAN_S); else full(q, cut);
    w.from = (u32)r.base; w.count = (u32)r.cap; const u32 id = draw(m.id, q, w); Box b = boxOf(d.box); for (float& h : b.h) h += 1; const int n = d.nInst; d.set = set(id, n, CELLS, light ? par::furn_lean::inst : par::building_low::inst, n, b); const float* rec = d.rec;
    if (blocks && n > 1) { // (its instances sorted by square, a box each)
      struct K { double k; i32 i; }; K* o = anew<K>(n); for (int k = 0; k < n; k++) { const float* e = d.ex + k * 6; o[k] = {fl((d.z + ((double)e[2] + e[5]) / 2) / BLOCK) * 1e6 + fl((d.x + ((double)e[0] + e[3]) / 2) / BLOCK), k}; } msort(o, n, [](const K& a, const K& b) { return a.k < b.k; });
      struct Bl { i32 first, n; float b[6]; }; Bl* B = anew<Bl>(n); int nb = 0; float* s = anew<float>(n * CELLS * 4);
      for (int k = 0; k < n; k++) { if (!k || o[k].k != o[k - 1].k) { B[nb].first = k; B[nb].n = 0; for (int c = 0; c < 6; c++) B[nb].b[c] = c < 3 ? 1e30f : -1e30f; nb++; } Bl& l = B[nb - 1]; l.n++; const float* e = d.ex + o[k].i * 6; for (int c = 0; c < 3; c++) { const double f = c == 0 ? d.x : c == 2 ? d.z : 0; l.b[c] = lo(l.b[c], (float)(e[c] + f - 0.5)); l.b[c + 3] = hi(l.b[c + 3], (float)(e[c + 3] + f + 0.5)); } memcpy(s + k * CELLS * 4, d.rec + o[k].i * CELLS * 4, CELLS * 16); }
      if (nb > 1) { rec = s; Kit::blocks(d.set, B, nb); } } // (the blocks before the records: the renderer keeps them from there)
    records(d.set, 0, n, CELLS, rec); stat[ST_BYTES] += n * CELLS * 16.0; near.in(i, id, 0, r.base, r.cap, 0, n); tested(i);
  }
  // the bounds it is tested by (its plain half's the same: the same answer), and what it hides
  void tested(int i) {
    TwRow& r = near.R.p[i]; const Form& d = D.p[i]; const u32 both[2] = {r.id, r.tw}; if (r.kind != TK_FARCITY) for (const u32 id : both) if (id) {
      if (r.kind != TK_FA) { const Form& q = d.like >= 0 ? D.p[d.like] : d; u32* p = PEN.t.rec(R_OCC_TEST, 2 + q.nb * 12); p[0] = id; p[1] = (u32)q.nb; memcpy(p + 2, q.bound, q.nb * 48); continue; }
      i32 L[64]; const int n = cellsOf(i, L, true); int nb = 0; for (int k = 0; k < n; k++) nb += D.p[near.C.p[L[k]].near].nb; u32* p = PEN.t.rec(R_OCC_TEST, 2 + nb * 12); p[0] = id; p[1] = (u32)nb; p += 2; for (int k = 0; k < n; k++) { const Form& q = D.p[near.C.p[L[k]].near]; memcpy(p, q.bound, q.nb * 48); p += q.nb * 12; } }
    if (d.nh) { u32* p = PEN.t.rec(R_OCC_HIDE, 2 + d.nh * 38); p[0] = r.id; p[1] = (u32)d.nh; memcpy(p + 2, d.hide, d.nh * sizeof(Hider)); r.occ = 1; r.so = 2; near.mark(i); }
  }
  // where it is: its box, its pieces; when it is first shown, and when they change
  void place(int i) {
    const TwRow& r = near.R.p[i]; Form& d = D.p[i]; d.placed = 1; const bool city = r.kind == TK_FARCITY; float b[6]; for (int k = 0; k < 6; k++) b[k] = (float)r.box[k]; const u32 f = IN_VIEW | (ranked && !city ? NEAR_FIRST : 0); box(r.id, b, f); if (r.tw) box(r.tw, b, f); if (d.mir) box(d.mir, b, IN_VIEW);
    if (city) { const Mass& m = M.p[d.mass]; const double o[3] = {m.x, -sink, m.z}; Stretch* p = Kit::parts(r.id, m.runs, 0, P_CULL, 4 * HZ_PIECE); for (int k = 0; k < m.runs; k++) { const int a = k * HZ_PIECE * 3; p[k].from = (u32)a; p[k].count = (u32)(m.ni - a < HZ_PIECE * 3 ? m.ni - a : HZ_PIECE * 3); for (int c = 0; c < 6; c++) p[k].box[c] = (float)(m.run[k * 6 + c] * m.s + o[c % 3] + (c < 3 ? -0.5 : 0.5)); } return; }
    if (d.far) { i32 L[64]; int n = 0, k = 0; if (r.kind == TK_FA) n = cellsOf(i, L, false); else if (d.P.n) { L[0] = -1; n = 1; } if (!n) return; const auto P = [&](int q) -> const Parts& { return L[q] < 0 ? d.P : D.p[near.C.p[L[q]].far].P; }; for (int q = 0; q < n; q++) k += some(P(q), 0); Stretch* p = Kit::parts(r.id, k, 0, P_CULL, FEW_FAR); for (int q = 0; q < n; q++) p = pieces(P(q), 0, p); return; }
    if (!d.P.n) return; auto half = [&](u32 id, int k) { if (split > 0) pieces(d.P, k, Kit::parts(id, some(d.P, k), (float)split, P_FAR, FEW)); else Kit::parts(id, 0, 0, 0); }; half(r.id, plain(r, d) ? 0 : 2); if (r.tw) half(r.tw, 0);
  }
  static int some(const Parts& P, int k) { int n = 0; for (int i = 0; i < P.n; i++) n += (i32)P.off[i * P.w + k + 1] > 0; return n; }
  static Stretch* pieces(const Parts& P, int k, Stretch* p) { for (int i = 0; i < P.n; i++) { const u32* o = P.off + i * P.w + k; if ((i32)o[1] <= 0) continue; p->from = o[0]; p->count = o[1]; memcpy(p->box, P.box + i * 6, 24); p++; } return p; }

  // ---- a frame. a: the camera, the ground's height under it; which of the city is shown at all (S_), RELIEF | RANKED, the split's distance, how far the far city has sunk
  // (m); bytes of meshes to send at most; what hides: on, reach, how many, corners, up to how high over the ground; the hour (Walled::hours). drawn: this
  // frame is drawn (else only what streams)
  enum { A_CAM, A_GROUND = 3, A_SHOWN, A_HOW, A_SPLIT, A_SINK, A_BUDGET, A_OCC, A_HOUR = 14, A_N = 25 };
  void frame(const double* a_, int drawn) {
    double a[A_N]; memcpy(a, a_, sizeof a); if (feeds) feeder(feeds); /* (feeds, not feeder: the first function whose address is taken is number 0 here) */ begin(); for (int k = 0; k < spent.n; k++) hfree(spent.p[k]); spent.n = 0;
    static const int USERS[3] = {SET, DRAW, MI}; for (const int k : USERS) { for (int q = 0; q < bin[k].n; q++) drop(k, bin[k].p[q]); bin[k].n = 0; } for (int q = 0; q < bin[MESH].n; q++) scrap(bin[MESH].p[q]); bin[MESH].n = 0;
    if (!farMi) { blanks(); for (int w = 0; w < WALLS; w++) dressWall(w); } farCity(a[A_HOUR + 2] > .3);
    upload(a[A_BUDGET]); int k = 0; for (int q = 0; q < made.n; q++) { const int i = made.p[q]; if (M.p[D.p[i].mass].in && D.p[i].given) make(i); else made.p[k++] = i; } made.n = k;
    k = 0; for (int q = 0; q < puts.n; q++) { const Put p = puts.p[q]; if (!M.p[p.mass].in) { puts.p[k++] = p; continue; } fill(M.p[p.mass].id, p.buf, p.at, p.d, p.bytes); spent.push(p.d); stat[ST_RUNS]++; stat[ST_RUN_BYTES] += p.bytes; } puts.n = k;
    for (int q = 0; q < turned.n; q++) { Mass& m = M.p[turned.p[q]]; m.turned = 0; for (int i = 0; i < near.R.n; i++) { const TwRow& r = near.R.p[i]; Form& d = D.p[i]; if (!r.used || !r.id || d.mass != turned.p[q] || r.kind == TK_FURN || r.kind == TK_FARCITY) continue; const int w = program(r, d, m, plain(r, d)); if (w != d.prog) wear(r.id, wall[d.prog = w].mi); if (r.tw) { const int v = program(r, d, m, true); if (v != d.prog2) wear(r.tw, wall[d.prog2 = v].mi); } } } turned.n = 0; // (damage changed its program)
    for (int q = 0; q < redo.n; q++) { const int i = redo.p[q]; if (!near.R.p[i].id) continue; if (D.p[i].placed) place(i); tested(i); } redo.n = 0; // (a far set of other cells; what hides, come after its cell was made)
    if (drawn) look(a); end();
  }
  // the far city's program: with its windows lit while the lamps are on (setup.h: which of the two is there)
  void farCity(bool night) {
    u32& m = farMis[night]; if (farMi && farMi == m) return; if (!m) { m = mi(farMat(tier, night)); put3(m, par::far_city_low::diffuse, 1, 1, 1); Photo none; memset(&none, 0, sizeof none); none.pic[0] = none.pic[2] = blank8; none.pic[1] = none.pic[3] = NEAREST; photoFar(m, photoed[night], none); if (night) { memset(&litHad, 0, sizeof litHad); const Lit no = {{0, 0, 0, 0}, 0, blank8, NEAREST}; litFar(m, litHad, no); } } farMi = m;
    for (int i = 0; i < near.R.n; i++) { const TwRow& r = near.R.p[i]; if (!r.used || r.kind != TK_FARCITY) continue; if (r.id) wear(r.id, m); if (r.tw) wear(r.tw, m); }
  }
  void look(const double* a) {
    const bool hour = hours(a + A_HOUR); for (Dress& d : wall) keep(d); if (farMis[1]) keepFar(farMis[1], farSeen); if (photo.pic[0]) for (int k = 0; k < 2; k++) if (farMis[k]) photoFar(farMis[k], photoed[k], photo); if (farMis[1] && streets.pic) litFar(farMis[1], litHad, streets);
    if (rows) { texelsAt(rowsTo, 0, rowsAt * Lamps::ROWS, Lamps::W, Lamps::ROWS, rows, Lamps::W * Lamps::ROWS); if (rowsAt == Lamps::PIECES - 1) mips(rowsTo); hfree(rows); rows = 0; }
    const bool sunk = a[A_SINK] != sink, how = split != a[A_SPLIT] || ranked != ((int)a[A_HOW] >> 1 & 1); sink = a[A_SINK]; split = a[A_SPLIT]; ranked = (int)a[A_HOW] >> 1 & 1;
    if (sunk || how) for (int i = 0; i < near.R.n; i++) { const TwRow& r = near.R.p[i]; if (!r.used || !r.id) continue; const bool city = r.kind == TK_FARCITY; if (city && sunk) { float t[16]; at_(t, r, M.p[D.p[i].mass]); Kit::place(r.id, t); } if ((how || city) && D.p[i].placed) place(i); } // (World.highHide; a switch of the diagnostics)
    hiding(a); const int s = (int)a[A_SHOWN], m = (s & S_CITY ? 1 << TK_GROUP | 1 << TK_CELL | 1 << TK_LOW : 0) | (s & S_FAR ? 1 << TK_FAR | 1 << TK_FA : 0) | (s & S_FURN ? 1 << TK_FURN : 0) | (s & S_FARCITY ? 1 << TK_FARCITY : 0), rel = (int)a[A_HOW] & RELIEF;
    if (m != mask || rel != relief) { mask = m; relief = rel; for (int i = 0; i < near.R.n; i++) if (near.R.p[i].used) near.mark(i); }
    if (hour) for (int i = 0; i < near.R.n; i++) if (near.R.p[i].used && near.R.p[i].kind == TK_FURN && near.R.p[i].sv == 1) lit(D.p[i]);
    live.n = 0; for (int q = 0; q < near.dirty.n; q++) tell(near.dirty.p[q]); near.dirty.n = 0; if (live.n) { u32* p = PEN.t.rec(R_OCC_LIVE, 1 + live.n); p[0] = (u32)live.n; memcpy(p + 1, live.p, live.n * 4); }
  }
  // what changed of a row since the renderer was last told
  void tell(int i) {
    TwRow& r = near.R.p[i]; r.dirty = 0; if (!r.used) { near.spare.push(i); return; } if (!r.id) return; Form& d = D.p[i];
    int s, n; Town::part(r, s, n); int t = r.more; if (r.key >= 0 && !r.foot) { if (r.tw) { s += r.cb; n -= r.cb; t -= r.pb; } else if (plain(r, d)) n -= r.pb; else { s += r.cb; n -= r.cb; } } // (t: its plain half; without the ground floors of tall buildings that are drawn far)
    if (d.mir) { const int s = (mask >> TK_CELL & 1) && r.mir; if (s != r.sm) { r.sm = (u8)s; if (s && !d.placed) place(i); show(d.mir, s); } }
    const int v = (mask >> r.kind & 1) && r.vis && (n > 0 || t > 0) && (relief || !r.rel);
    if (r.rel && near.casts && caster && r.cast != r.sc) { r.sc = r.cast; if (Kit::casts) { cast(r.id, r.cast); if (r.tw) cast(r.tw, r.cast); } } // (relief casts near the camera only)
    if (r.occ && r.vis != r.so) { r.so = r.vis; live.push((i32)(r.id | (r.vis ? 0x80000000u : 0))); } // (what hides others counts while it's chosen, shown or not)
    if (r.key >= 0) { if (v != r.sv || (v && (s != r.sa || n != r.sn || t != r.st))) { r.sa = s; r.sn = n; r.st = t; r.sv = (u8)v; if (v && !d.placed) place(i); if (n > 0) range(r.id, (u32)s, (u32)n); if (t > 0) range(r.tw, (u32)r.base, (u32)t); show(r.id, v && n > 0); if (r.tw) show(r.tw, v && t > 0); } return; }
    if (v && (s != r.sa || n != r.sn)) { r.sa = s; r.sn = n; range(r.id, (u32)s, (u32)n); }
    if (v != r.sv) { r.sv = (u8)v; if (v) { if (!d.placed) place(i); if (r.kind == TK_FURN) lit(d); } show(r.id, v); if (r.tw) show(r.tw, v); }
  }
  void lit(Form& d) { if (!d.dress.lean) keep(d.dress); } // (furn_lean has the hour from the frame's own numbers)
  // the renderer's own test: its settings, on only near the ground; the buildings damaged since
  void hiding(const double* a) {
    const double *o = a + A_OCC, on = o[0] && a[1] - a[A_GROUND] < o[4], v[5] = {on, o[1], o[2], o[3], 1}; bool same = true; for (int k = 0; k < 5; k++) same &= v[k] == occ[k];
    if (!same) { memcpy(occ, v, sizeof v); u32* p = PEN.t.rec(R_OCC, 12); p[0] = on ? 1 : 0; p[1] = (u32)o[2]; p[2] = (u32)o[3]; p[3] = 0; const double q[4] = {o[1], grid[0], grid[1], grid[2]}; memcpy(p + 4, q, 32); }
    if (healed || hurt.n > told_) { const int f = healed ? 0 : told_, n = hurt.n - f; u32* p = PEN.t.rec((u32)R_OCC_DEAD | (healed ? 1u << 16 : 0), 1 + n); p[0] = (u32)n; for (int k = 0; k < n; k++) p[1 + k] = (u32)nums.of(hurt.p[f + k]) | 0x80000000u; told_ = hurt.n; healed = 0; }
  }
  void heal() { if (hurt.n) healed = 1; hurt.n = told_ = 0; }
  // the layer gone (gone: the city too, its meshes with it): what is drawn is to be made again
  void leave(int gone) {
    begin(); dropAll(); for (auto& b : bin) if (&b != &bin[MESH]) b.n = 0; made.n = redo.n = 0; undress(); farMi = 0; memset(farMis, 0, sizeof farMis); memset(farSeen, 0, sizeof farSeen); memset(&photo, 0, sizeof photo); memset(photoed, 0, sizeof photoed); memset(&streets, 0, sizeof streets); hfree(rows); rows = 0; mask = relief = -1; memset(occ, 0, sizeof occ); told_ = 0; stat[ST_DRAWS] = stat[ST_TWINS] = 0;
    for (int i = 0; i < near.R.n; i++) { TwRow& r = near.R.p[i]; if (!r.used) continue; r.id = r.tw = 0; near.look = 1; D.p[i].set = 0; D.p[i].dress = {}; D.p[i].placed = 0; made.push(i); }
    if (gone) { for (int q = 0; q < bin[MESH].n; q++) scrap(bin[MESH].p[q]); bin[MESH].n = 0; for (int g = 0; g < M.n; g++) if (M.p[g].id) { scrap(M.p[g].id); M.p[g].id = 0; M.p[g].in = 0; } }
  }
  void end_() {
    for (int i = 0; i < near.R.n; i++) if (near.R.p[i].used) bare(D.p[i]); for (int g = 0; g < M.n; g++) { hfree(M.p[g].data); hfree(M.p[g].rank); hfree(M.p[g].run); } for (int k = 0; k < puts.n; k++) hfree(puts.p[k].d); for (int k = 0; k < spent.n; k++) hfree(spent.p[k]);
    hfree(rows); near.end(); if (far) { far->end(); hfree(far); } for (auto& b : bin) hfree(b.p); void* P[] = {M.p, D.p, puts.p, spent.p, up.p, made.p, redo.p, turned.p, farRow.p, hurt.p, live.p, nums.k, nums.v}; for (void* p : P) hfree(p); Kit::free();
  }
};
}

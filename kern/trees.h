// The trees, bushes, stones and grass as they are drawn (the layer src/gfx/layers/flora.js hands on): kern/grove.h says what there is round the
// camera, this makes it in the renderer (kern/pen.h) and keeps it up to date.
//   models    a drawable a variant and detail, its trees in blocks round the camera where there are many (High, Ultra)
//   pictures  an impostor is a tight star of SPOKES spokes round the tree as its captured view shows it. Within MID_D a drawable a 550 m square and
//             form: alpha-tested to SOLID_D, solid past it (no discard: early depth kept); High and Ultra one form, alpha-tested. Past MID_D one
//             a chunk (Grove::lump; more where it has over MOST), a block a cell, a 4-spoke diamond, its spokes MID_K longer (#543, #566); a far
//             block's tree is one triangle from TRI_D, where it is under 6 pixels tall on the tablet. High and Ultra keep the star: with the full
//             models ending farther out, the change to a solid cone was plain to see
//   grass     its records in pages (Grove Lawn), sent once as a cell is made; what is drawn is the pages within reach, a block each
//   the atlas every variant pictured from oct x oct directions, by the renderer itself: two views (colour, normals) of the same drawables, then the
//             support table (how far each view reaches), then done. Each step waits for a frame that was really drawn: a view asked for once stays
//             pending through a frame the renderer skipped (the GPU behind), and the next step would hide its drawables before it was drawn: an
//             empty atlas, no pictures for the whole flight
//             Their drawables are on a layer bit the screen draws too (all 8 are taken), 5 km under sea level: nothing else of that bit is there
#pragma once
#include "grove.h"
#include "pen.h"
#include "mirrored.h"
namespace grove {
using namespace game;
enum { SPOKES = 8, VT = 3, IT = 2 }; static const float MID_K = 1.2f; static const double SOLID_D = 400, TRI_D = 2500, DIA_D = 1300, FOUR_D = 2400, DEEP = -5000; // (VT, IT: x 4 numbers a record, a model's and a picture's)
enum Pic { LEAF, STONE, STONE_N, SHADE, BLANK, PICS }; // (the page's textures: the leaves, the stones and their normals, the ground's sun shadow, a white one)
enum { DIAMOND_I = 0, TRIANGLE_I = 12, STAR_I = 15 }; // (where each form of a far tree begins in the one mesh of them all)
enum Dress { LEAFY, STONY, STAR, TRIANGLE };
static const u32 LEAF_S = MIPS | aniso(1), STONE_S = LEAF_S | REPEAT; // (aniso: src/aniso.js LOW_ANISO)
struct Plant { float x, y, z, R, sway; i32 stone, cast; u32 far, near, mid, twigs; }; // (its ball; its meshes; mid, twigs: 0 none)
struct Stand { i32 a, b, c, used; float box[6]; Many form[2]; float cut[2], full[2], end[2]; };
struct Sub { Many m; u32 other; i32 has, tri, dia; float cut, full, end; Block* blk; float* far; u8* in; i32 nb; void forget() { hfree(blk); hfree(far); hfree(in); blk = 0; far = 0; in = 0; nb = 0; } }; // (other: its material instance in its other form, once it has been; blk: its blocks, far: how far each is seen, in: which the renderer has)
struct Clump { Row<Sub> subs; i32 on, block; float box[6]; double at[3]; }; // (at: where the camera was when its blocks were sifted)
struct Patch { u32 mesh; Row<Many> subs; Row<i32> nb; i32 n; };
static float farOf(const float* b, const double* e) { double f = 0; for (int q = 0; q < 3; q++) { const double a = hi(ab(e[q] - b[q]), ab(e[q] - b[q + 3])); f += a * a; } return (float)f; }

struct Trees : Kit {
  Grove* g; Lawn* l; Plant* P; i32 nP, rich, detail, gx, gy, oct, cell, w, h; float band; u32 coverMat, bladeMat; // (detail: the near models drawn; gx, gy variants, oct views, cell px in the atlas)
  u32 pic[PICS]; float shade[4], look[4]; i32 dressed[PICS + 1]; double eye[3], time; bool on;
  Many* model; Row<Stand> near, pool; Clump clump[L1 * L1 + L2 * L2]; Patch patch[3]; u32 blades[2]; Many close[2]; double bx, bz; double px, py, pz; i32 placed, nModels, nGrass;
  u32 star, diamond, far, table, colour, normal, reachOf; float cutNow, fullNow, endNow;
  i32 step, from, captured, stones, had; u32 cv[3], ct[3], cdepth, cquad; Row<u32> cd, cs, cm; // (the capture's own things)

  struct Both { Row<Stand>* r[2]; Row<Stand>** begin() { return r; } Row<Stand>** end() { return r + 2; } };
  Both rows() { return {{&near, &pool}}; }

  // ---- meshes and textures of its own
  u32 fan(float y, int skip, bool triangle) {
    const int n = SPOKES + 1 + (triangle ? 3 + SPOKES + 1 : 0); float* p = azero<float>(n * 3); u16* ix = anew<u16>(SPOKES * 6 + 3); int k = 0; for (int q = 0; q <= SPOKES; q++) { p[q * 3] = (float)q; p[q * 3 + 1] = y; }
    for (int q = 0; q < SPOKES; q += skip) { ix[k++] = SPOKES; ix[k++] = (u16)q; ix[k++] = (u16)((q + skip) % SPOKES); }
    if (triangle) { const float t[9] = {0, 1, 0, 1, -1, 0, -1, -1, 0}; memcpy(p + (SPOKES + 1) * 3, t, 36); ix[k++] = SPOKES + 1; ix[k++] = SPOKES + 3; ix[k++] = SPOKES + 2; const int o = SPOKES + 4; for (int q = 0; q <= SPOKES; q++) { p[(o + q) * 3] = (float)q; p[(o + q) * 3 + 1] = 1; } for (int q = 0; q < SPOKES; q++) { ix[k++] = (u16)(o + SPOKES); ix[k++] = (u16)(o + q); ix[k++] = (u16)(o + (q + 1) % SPOKES); } } /* (far: the diamond, the triangle, the star: DIAMOND_I ..) */
    const Attr A = {POSITION, 0, F32 | 2, 0, 0, 12}; const Buf B = {p, (u32)n * 12}; return mesh(n, &A, 1, &B, 1, ix, k, {{0, 0, 0}, {1, 1, 1}});
  }
  static int levels(int a, int b) { int m = a > b ? a : b, n = 1; while (m >>= 1) n++; return n; }
  void make() {
    star = fan(1, 1, false); if (rich) { diamond = far = 0; } else { diamond = fan(MID_K, 2, false); far = fan(MID_K, 2, true); }
    float* v = anew<float>(nP * 4); for (int k = 0; k < nP; k++) { v[k * 4] = (float)(k % gx); v[k * 4 + 1] = (float)(k / gx); v[k * 4 + 2] = P[k].stone ? -P[k].R : P[k].R; v[k * 4 + 3] = P[k].y; } // (where in the atlas, how big (less than 0: a stone), how high its middle)
    table = texture(nP, 1, RGBA32F); texels(table, nP, 1, v, (u32)nP * 16);
    const int lv = levels(w, h); colour = texture(w, h, SRGBA8, lv, ON_TARGET); normal = texture(w, h, RGBA8, lv, ON_TARGET); reachOf = texture(SPOKES, nP * oct * oct, RGBA8, 1, ON_TARGET); had = 1;
  }

  // ---- material instances: one a drawable (a set needs its own), every sampler bound. Pictures that come late, and the ground's shadow, are given
  // to all there are (each)
  u32 dress(u32 m, int as) {
    if (as == LEAFY || as == STONY) { namespace p = par::veg_low; put(m, p::transl, as == LEAFY ? 1.f : 0.f); put(m, p::rough, as == LEAFY ? 0.78f : 0.95f, 0); put(m, p::photoR, 0, 0, 0, 0); put3(m, p::day, 1, 1, 1); put(m, p::sun, 0, 1, 0, 0); }
    else if (as == STAR) { namespace p = par::octimp_low; tex(m, p::map, colour, MIPS); tex(m, p::tImpN, normal, MIPS); tex(m, p::tSup, reachOf, NEAREST); tex(m, p::impVar, table, NEAREST); put(m, p::dims, (float)(gx * oct), (float)(gy * oct)); put(m, p::transl, 1); put(m, p::views, (float)oct, (float)g->usual); put(m, p::rough, rich ? 0 : 0.5f, 0); } /* (rough: how far out past its outline a tree's edge fades, of a pixel: Low and Medium, whose window has samples to cover some of) */
    else { namespace p = par::tree_far; tex(m, p::map, colour, MIPS); tex(m, p::sgInstances, pic[BLANK], LINEAR); tex(m, p::tSup, reachOf, NEAREST); tex(m, p::impVar, table, NEAREST); put(m, p::dims, (float)(gx * oct), (float)(gy * oct)); put(m, p::transl, 1); put(m, p::views, (float)oct); } // (its set's slot known to the renderer before a drawable with trees is given it)
    for (int k = LEAF; k <= SHADE; k++) wearPic(m, as, k); wearShade(m, as); return m;
  }
  void wearPic(u32 m, int as, int k) const {
    const u32 t = pic[k] ? pic[k] : pic[BLANK]; if (k == SHADE) tex(m, as <= STONY ? par::veg_low::tShadow : as == STAR ? par::octimp_low::tShadow : par::tree_far::tShadow, t, LINEAR);
    else if (as <= STONY) { if (k == (as == LEAFY ? LEAF : STONE)) tex(m, par::veg_low::map, t, as == LEAFY ? LEAF_S : STONE_S); else if (k == STONE_N) tex(m, par::veg_low::normalMap, as == LEAFY ? pic[BLANK] : t, as == LEAFY ? LINEAR : STONE_S); } // (leaves read no normal map: something is bound all the same)
  }
  void wearShade(u32 m, int as) const { put4(m, as <= STONY ? par::veg_low::tsh : as == STAR ? par::octimp_low::tsh : par::tree_far::tsh, shade); }
  template <class F> void each(F f) {
    for (int k = 0; k < nP * 4; k++) if (model[k].mi) f(model[k].mi, P[of(k)].stone ? STONY : LEAFY);
    for (Row<Stand>* R : rows()) for (int k = 0; k < R->n; k++) for (const Many& m : R->p[k].form) if (m.mi) f(m.mi, STAR);
    for (Clump& c : clump) for (int k = 0; k < c.subs.n; k++) { const Sub& u = c.subs.p[k]; f(u.m.mi, u.tri ? TRIANGLE : STAR); if (u.other) f(u.other, c.block && !u.tri ? TRIANGLE : STAR); }
    for (Patch& q : patch) for (int k = 0; k < q.subs.n; k++) f(q.subs.p[k].mi, LEAFY);
  }

  // ---- the models (in model[]: a variant's plain and detailed one, then every variant's middle one, then every variant's for right by the camera)
  int of(int k) const { return k < nP * 2 ? k >> 1 : (k - nP * 2) % nP; }
  void models() {
    Vec<Draw> V; if (g->models(V, g->lo) >= 0) { nModels = 0; for (int k = 0; k < V.n; k++) {
      const Draw& d = V[k]; nModels += d.n; if (d.b == 1 && !detail) continue; const Plant& p = P[d.a]; Many& m = model[d.b == 2 ? nP * 2 + d.a : d.a * 2 + d.b]; if (!d.n) { if (m.set) m.count(*this, 0); continue; }
      if (!m.mi) { m.mi = dress(mi(p.stone ? mat::veg_low_rock : mat::veg_low), p.stone ? STONY : LEAFY); How w; w.cast = d.b == 1 && p.cast; m.d = draw(d.b == 2 ? p.mid : d.b ? p.near : p.far, m.mi, w); }
      m.fill(*this, d.rec, d.n, d.blk, d.nb, boxOf(d.box), VT, par::veg_low::sgInstances); } }
    V.n = 0; if (g->closest(V) >= 0) for (int k = 0; k < V.n; k++) { const Draw& d = V[k]; const Plant& p = P[d.a]; Many& m = model[nP * 3 + d.a]; if (!d.n) { if (m.set) m.count(*this, 0); continue; } if (!m.mi) { m.mi = dress(mi(mat::veg_low), LEAFY); How w; w.cast = p.cast; m.d = draw(p.twigs, m.mi, w); } m.fill(*this, d.rec, d.n, d.blk, d.nb, boxOf(d.box), VT, par::veg_low::sgInstances); }
    cutNow = (float)g->cut; fullNow = g->full ? (float)g->full : 1e9f; endNow = g->full ? (float)g->end : 1e9f; for (int k = 0; k < nP * 4; k++) { Many& m = model[k]; if (!m.mi) continue; show(m.d, on && m.n > 0 && !(off & 1)); if (!m.n || !on) continue; const int v = of(k); const bool swaps = k < nP * 2 && g->swap && g->mids >> v & 1; if (k >= nP * 3) put(m.mi, par::veg_low::wind, (float)time, P[v].sway, (float)g->by, (float)(g->by * grove::TWIG_BAND)); else put(m.mi, par::veg_low::wind, (float)time, P[v].sway, swaps ? (float)g->swap : cutNow, swaps ? (float)(g->swap * MID_BAND) : band); }
  }

  // ---- the pictures within MID_D: a drawable a square and form, shown while its band of distances reaches the square
  void stands() {
    Vec<Draw> V; if (g->stands(V) >= 0) {
      for (int k = 0; k < near.n; k++) near.p[k].used = 0; for (int k = 0; k < V.n; k++) { V[k].m = -1; for (int q = 0; q < near.n; q++) { Stand& s = near.p[q]; if (s.a == V[k].a && s.b == V[k].b && s.c == V[k].c) { s.used = 1; V[k].m = q; break; } } }
      int* at = anew<int>(near.n + 1); int n = 0; for (int q = 0; q < near.n; q++) { at[q] = n; if (near.p[q].used) near.p[n++] = near.p[q]; else pool.push(near.p[q]); } near.n = n;
      for (int k = 0; k < V.n; k++) {
        const Draw& d = V[k]; int q = d.m < 0 ? -1 : at[d.m]; if (q < 0) { q = near.n; if (pool.n) near.push(pool.p[--pool.n]); else { Stand s = {}; for (int f = 0; f < (rich ? 1 : 2); f++) { s.form[f].mi = dress(mi(f ? mat::octimp_low : mat::octimp_low), STAR); s.form[f].d = draw(star, s.form[f].mi); s.cut[f] = -1; } near.push(s); } }
        Stand& s = near.p[q]; s.a = d.a; s.b = d.b; s.c = d.c; memcpy(s.box, d.box, 24); for (Many& m : s.form) if (m.mi) m.fill(*this, d.rec, d.n, 0, 0, boxOf(d.box), IT, par::octimp_low::sgInstances);
      }
    }
    for (int k = 0; k < near.n; k++) { Stand& s = near.p[k]; const double gap = boxGap(s.box, eye[0], eye[1], eye[2]), a2 = gap * gap, b2 = farOf(s.box, eye);
      for (int f = 0; f < 2; f++) if (s.form[f].mi) { const double a = f ? SOLID_D : 0, b = rich || f ? MID_D : SOLID_D; show(s.form[f].d, on && !(off & 2) && a2 < b * b && b2 >= a * a); if (s.full[f] != fullNow || s.end[f] != endNow || s.cut[f] < 0) { s.full[f] = fullNow; s.end[f] = endNow; put(s.form[f].mi, par::octimp_low::seen, fullNow, endNow); } if (s.cut[f] != cutNow) { s.cut[f] = cutNow; put(s.form[f].mi, par::octimp_low::imp, cutNow, band, (float)a, (float)b); } } }
    for (int k = 0; k < pool.n; k++) for (const Many& m : pool.p[k].form) if (m.d) show(m.d, false);
  }

  // ---- past it: the chunks, the changed ones sent nearest first, about 3 MB a frame
  void amount(int k) { Clump& c = clump[k]; if (!c.subs.n) return; const Lump& L = g->lumpNo(k); const int n = L.far ? L.nBig : L.n; c.on = L.vis; for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; const int m = n - s * MOST; u.m.count(*this, m < 0 ? 0 : m < u.has ? m : u.has); } }
  // the blocks of a chunk with a tree to be seen from here: none that is nearer than MID_D, whose trees are all drawn by stands(), nor past where the last of it ends. (On the tablet two in five of all the trees sent were one or the
  // other, each worked out corner by corner for nothing.) 60 m to spare: a tree's height, and how far the camera goes before the next time. Whether they're others than before; B, nB: they
  static constexpr double SPARE = 60;
  bool sift(Sub& u, const Block*& B, int& nB) {
    static const Block NONE = {0, 0, {0, 0, 0, 0, 0, 0}}; bool other = false; int n = 0; for (int k = 0; k < u.nb; k++) { const float* b = u.blk[k].b; const double near_ = sq(MID_D - SPARE); const u8 in = farOf(b, eye) > near_ && boxGap(b, eye[0], eye[1], eye[2]) < u.far[k] + SPARE; other |= in != u.in[k]; u.in[k] = in; n += in; }
    if (!other) return false; Block* o = anew<Block>(n + 1); int m = 0; for (int k = 0; k < u.nb; k++) if (u.in[k]) o[m++] = u.blk[k]; B = m ? o : &NONE; nB = m ? m : 1; return true; // (no block at all: the renderer would draw every record)
  }
  void dropGone() { for (int q = 0; q < g->gone.n; q++) { Clump& c = clump[g->gone.p[q]]; for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; const u32 o = u.other; u.m.drop(*this); drop(MI, o); u.forget(); } c.subs.n = c.on = 0; } g->gone.n = 0; }
  void chunks() {
    for (int sent = 0; sent < 3000000;) {
      Draw d; const int k = g->lump(d); if (k < 0) break; dropGone(); Clump& c = clump[k]; c.block = !rich && k >= L1 * L1; memcpy(c.box, d.box, 24); memcpy(c.at, eye, 24);
      for (int s = 0; s * MOST < d.n || s < c.subs.n; s++) {
        if (s == c.subs.n) { Sub u = {}; u.m.mi = dress(mi(rich ? mat::octimp_low : c.block ? mat::octimp_far : mat::octimp_low_solid), STAR); How w; u.dia = c.block; if (!rich) { w.from = STAR_I; w.count = SPOKES * 3; } u.m.d = draw(rich ? star : far, u.m.mi, w); u.cut = -1; c.subs.push(u); }
        Sub& u = c.subs.p[s]; const int a = s * MOST, n = d.n - a; u.has = n < 0 ? 0 : n < MOST ? n : MOST; if (!u.has) continue; const int b0 = d.sub[s], b1 = s + 1 < DRAWS ? d.sub[s + 1] : d.nb;
        const Block* B = d.blk + b0; int nB = b1 - b0; u.forget(); { u.nb = nB; u.blk = (Block*)halloc(nB * sizeof(Block) + 8); memcpy(u.blk, B, nB * sizeof(Block)); u.far = (float*)halloc(nB * 4 + 8); memcpy(u.far, d.far + b0, nB * 4); u.in = (u8*)halloc(nB + 8); memset(u.in, 2, nB + 8); sift(u, B, nB); }
        u.m.fill(*this, d.rec + a * 8, u.has, B, nB, boxOf(d.box), IT, u.tri ? par::tree_far::sgInstances : par::octimp_low::sgInstances);
      }
      sent += d.n * IT * 16; amount(k);
    }
    dropGone(); /* (the chunks the camera has gone 30 m from since: four a frame that change, so that no frame has them all) */
    for (int k = 0, left = 4; k < L1 * L1 + L2 * L2 && left > 0; k++) { Clump& c = clump[k]; if (!c.subs.n || !c.on) continue; const double x = eye[0] - c.at[0], y = eye[1] - c.at[1], z = eye[2] - c.at[2]; if (x * x + y * y + z * z < 900) continue; memcpy(c.at, eye, 24); bool other = false; for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; const Block* B; int nB; if (u.m.set && u.nb && sift(u, B, nB)) { blocks(u.m.set, B, nB); other = true; } } left -= other; }
    if (!placed || (eye[0] - px) * (eye[0] - px) + (eye[1] - py) * (eye[1] - py) + (eye[2] - pz) * (eye[2] - pz) > 400) { placed = 1; px = eye[0]; py = eye[1]; pz = eye[2]; const int n = g->place(); for (int k = 0; k < n; k++) amount(g->out.p[k]); }
    for (Clump& c : clump) { if (!c.subs.n) continue;
      if (c.block) { const int was = c.subs.p[0].tri, tri = boxGap(c.box, eye[0], eye[1], eye[2]) > TRI_D + (was ? -100 : 100); // (triangles once all of it is past TRI_D, 100 m either way; till then all eight corners, one view: the nearest of a block can be 1 km off)
        for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; if (u.tri == tri || !u.m.set) continue; const u32 m = u.other ? u.other : dress(mi(tri ? mat::tree_far : mat::octimp_far), tri ? TRIANGLE : STAR); u.other = u.m.mi; u.m.mi = m; u.tri = tri; wear(u.m.d, m); range(u.m.d, tri ? TRIANGLE_I : STAR_I, tri ? 3 : SPOKES * 3); u.cut = -1; } }
      /* (a chunk past DIA_D: one view of each tree, not two that blend, octimp_far; past FOUR_D four corners round its middle, not eight. From DIA_D on they showed: a round crown 18 pixels tall was a diamond. 50 m either way) */
      else if (!rich) { const double far_ = boxGap(c.box, eye[0], eye[1], eye[2]); const int was = c.subs.p[0].dia, dia = (far_ > DIA_D + (was ? -50 : 50)) + (far_ > FOUR_D + (was > 1 ? -50 : 50));
        for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; if (u.dia == dia || !u.m.set) continue; if (!u.dia != !dia) { const u32 m = u.other ? u.other : dress(mi(dia ? mat::octimp_far : mat::octimp_low_solid), STAR); u.other = u.m.mi; u.m.mi = m; wear(u.m.d, m); u.cut = -1; } u.dia = dia; range(u.m.d, dia > 1 ? DIAMOND_I : STAR_I, dia > 1 ? 12 : SPOKES * 3); } }
      for (int s = 0; s < c.subs.n; s++) { Sub& u = c.subs.p[s]; show(u.m.d, on && !(off & 4) && c.on && u.m.n > 0); if (u.full != fullNow || u.end != endNow || u.cut < 0) { u.full = fullNow; u.end = endNow; put(u.m.mi, u.tri ? par::tree_far::seen : par::octimp_low::seen, fullNow, endNow); } if (u.cut != cutNow) { u.cut = cutNow; put(u.m.mi, u.tri ? par::tree_far::imp : par::octimp_low::imp, cutNow, band, (float)MID_D, 1e9f); } } }
  }
  void noPictures() { for (Row<Stand>* R : rows()) for (int k = 0; k < R->n; k++) for (const Many& m : R->p[k].form) if (m.d) show(m.d, false); for (Clump& c : clump) for (int s = 0; s < c.subs.n; s++) show(c.subs.p[s].m.d, false); }

  // ---- the grass
  void grass(bool vis, double R) {
    for (int q = 0; q < l->sends.n; q++) {
      const Send& e = l->sends.p[q]; Patch& t = patch[e.kind]; const int size = l->size[e.kind], per = l->subs[e.kind], k = e.page / per; if (k < DRAWS) {
        while (t.subs.n <= k) { Many m = {}; m.mi = dress(miOf(coverMat), LEAFY); m.d = draw(t.mesh, m.mi); m.need(*this, per * size, VT, par::veg_low::sgInstances, 1); const Block one = {0, 1, {}}; blocks(m.set, &one, 1); m.count(*this, per * size); t.subs.push(m); t.nb.push(0); } // (a block of one record, sent first: the renderer keeps the set's records from then on)
        float* rec = anew<float>(e.n * VT * 4); memcpy(rec, e.rec, e.n * VT * 16); records(t.subs.p[k].set, e.page % per * size, e.n, VT, rec); } } l->unsent();
    if (l->dirty) { nGrass = 0; for (int k = 0; k < 3; k++) { Draw D; l->blocks(k, D); Patch& t = patch[k]; t.n = D.n; nGrass += D.n; for (int s = 0; s < t.subs.n; s++) { const int from = D.sub[s], nb = s < D.m ? (s + 1 < DRAWS ? D.sub[s + 1] : D.nb) - from : 0; t.nb.p[s] = nb; if (nb) { blocks(t.subs.p[s].set, D.blk + from, nb); bounds(t.subs.p[s].set, boxOf(D.box)); } } } l->dirty = 0; }
    /* near by, each blade a shape: new ones when the camera has moved on, or cells came in */
    const double NEAR_[2] = {blades[0] ? (rich ? 15. : 10.) : 0, blades[1] ? (rich ? 24. : 15.) : 0}; const double ax = l->x - bx, az = l->z - bz; const bool again = l->moved || ax * ax + az * az > 2.25; if (again && vis) { l->moved = 0; bx = l->x; bz = l->z;
      for (int k = 0; k < 2; k++) if (blades[k]) { Many& m = close[k]; if (!m.mi) { m.mi = dress(miOf(bladeMat), LEAFY); m.d = draw(blades[k], m.mi); } Vec<float> rec; Vec<Block> blk; l->close(k, NEAR_[k] + 1.5, rec, blk); const int n = rec.n / Lawn::TUFT; if (n) { float b[6]; empty(b); for (int q = 0; q < blk.n; q++) grow(b, blk[q]); float* r = anew<float>(rec.n); memcpy(r, rec.p, rec.n * 4); m.fill(*this, r, n, blk.p, blk.n, boxOf(b), VT, par::veg_low::sgInstances); } else m.n = 0; } }
    const auto air = [&](u32 m, double band) { namespace p = par::veg_low; put(m, p::wind, (float)time, 1, (float)R, (float)band); const Mirrored& g = theMirrored(); tex(m, p::normalMap, g.photo[0] ? g.photo[0] : pic[BLANK], g.photo[0] ? g.photo[1] : LINEAR); put(m, p::rough, g.gain, g.photoK); put4(m, p::press, PRESSED); put(m, p::photoR, g.photoR[0], g.photoR[1], g.photoR[2], g.photoR[3]); if (g.day[0] > 0) { put3(m, p::day, g.day); put4(m, p::sun, g.sun); } }; /* (the ground's close photograph: veg_low.mat) */
    for (int k = 0; k < 2; k++) if (close[k].mi) { const bool v = vis && close[k].n; show(close[k].d, v); if (v) air(close[k].mi, NEAR_[k]); }
    for (int k = 0; k < 3; k++) for (int s = 0; s < patch[k].subs.n; s++) { const bool v = vis && patch[k].nb.p[s]; show(patch[k].subs.p[s].d, v); if (v) air(patch[k].subs.p[s].mi, k < 2 ? NEAR_[k] : 0); }
  }

  // ---- the atlas
  // a view of a variant: its tile, 1 / radius, turned so that the view is down -z, its middle at the origin; column-major
  static void viewOf(double ex, double ey, double tx, double ty, const Plant& p, float* m) {
    const double x = (ex + ey) / 2, z = (ex - ey) / 2, y = 1 - ab(x) - ab(z), dl = hyp3(x, y, z), d[3] = {x / dl, y / dl, z / dl}; const bool top = ab(d[1]) > 0.999; const double up[3] = {0, top ? 0. : 1., top ? -1. : 0.};
    double r[3][3]; auto cross = [](const double* a, const double* b, double* o) { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; }; cross(up, d, r[0]); const double l = hyp3(r[0][0], r[0][1], r[0][2]); for (double& q : r[0]) q /= l; cross(d, r[0], r[1]); memcpy(r[2], d, 24);
    memset(m, 0, 64); const double k = 1 / (double)p.R, t[3] = {tx, ty, -5}; for (int a = 0; a < 3; a++) { for (int c = 0; c < 3; c++) m[c * 4 + a] = (float)(r[a][c] * k); m[12 + a] = (float)(t[a] - (r[a][0] * p.x + r[a][1] * p.y + r[a][2] * p.z) * k); } m[15] = 1;
  }
  void lookDown(u32 v, double r, double t, bool middle) { // (an orthographic camera at the origin down there, 0 to r and t, or either side of it)
    double at[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, DEEP, 0, 1}, p[16] = {}; const double n = 0.01, f = 10; p[0] = 2 / r; p[5] = 2 / t; p[10] = -2 / (f - n); p[12] = p[13] = middle ? 0 : -1; p[14] = -(f + n) / (f - n); p[15] = 1; camera(v, at, p, n, f);
  }
  void capture(int frame, int bit) {
    if (!step) {
      const int N = oct; stones = pic[STONE] != 0; cdepth = texture(w, h, DEPTH24, 1, ON_TARGET); ct[0] = target(colour, cdepth); ct[1] = target(normal, cdepth);
      for (int k = 0; k < 2; k++) { cv[k] = view(ct[k], bit, true); lookDown(cv[k], gx * N * 2, gy * N * 2, false); global(cv[k], 3, (float)k, 0, 0, 0); } // (slot 3: which of the two, impcap_low)
      float down[16]; memcpy(down, UNIT, 64); down[13] = (float)DEEP; How q; q.bits = bit; q.at = down;
      for (int i = 0; i < nP; i++) {
        const Plant& p = P[i]; const int bx = i % gx * N, by = i / gx * N; float* rec = anew<float>(N * N * 16); for (int a = 0; a < N; a++) for (int b = 0; b < N; b++) viewOf(a / (N - 1.) * 2 - 1, b / (N - 1.) * 2 - 1, (bx + a) * 2 + 1, (by + b) * 2 + 1, p, rec + (a * N + b) * 16);
        namespace c = par::impcap_low; const u32 m = mi(mat::impcap_low); cm.push(m); if (!p.stone) { tex(m, c::map, pic[LEAF], LEAF_S); put(m, c::capt, 1, 1, 1, 1); } else if (stones) { tex(m, c::map, pic[STONE], STONE_S); put(m, c::capt, 1, 1, 1, 2); } else put(m, c::capt, 0.25415209f, 0.23455058f, 0.21586050f, 0); // (0x8a8580: till the stones' picture is in)
        const u32 d = draw(p.far, m, q); cd.push(d); const u32 s = set(d, N * N, 4, c::sgInstances, N * N, {{(bx + N / 2.f) * 2, (by + N / 2.f) * 2, -5}, {N + 1.f, N + 1.f, 2}}); cs.push(s); records(s, 0, N * N, 4, rec); show(d, true);
      }
      once(cv[0]); once(cv[1]); from = frame; step = 1; return;
    }
    if (frame <= from) return;
    if (step == 1) { // (the support table, from the colours' smaller levels: a square that fills its view)
      for (int k = 0; k < cd.n; k++) show(cd.p[k], false); ct[2] = target(reachOf); cv[2] = view(ct[2], bit, false); lookDown(cv[2], 2, 2, true);
      const float y = (float)DEEP; float* v = anew<float>(12); const float V[12] = {-2, y - 2, -5, 2, y - 2, -5, 2, y + 2, -5, -2, y + 2, -5}; memcpy(v, V, 48); u16* ix = anew<u16>(6); const u16 I[6] = {0, 1, 2, 0, 2, 3}; memcpy(ix, I, 12);
      const Attr A = {POSITION, 0, F32 | 2, 0, 0, 12}; const Buf B = {v, 48}; cquad = mesh(4, &A, 1, &B, 1, ix, 6, {{0, y, -5}, {2, 2, 0.1f}});
      const u32 m = mi(mat::impsup_low); cm.push(m); tex(m, par::impsup_low::tA, colour, MIPS); put(m, par::impsup_low::sup, (float)cell, (float)gx, (float)oct, 0); How q; q.bits = bit; const u32 d = draw(cquad, m, q); cd.push(d); show(d, true); once(cv[2]); from = frame; step = 2; return;
    }
    dropCapture(); captured = 1;
  }
  void dropCapture() {
    for (int k = 0; k < cs.n; k++) drop(SET, cs.p[k]); for (int k = 0; k < cd.n; k++) drop(DRAW, cd.p[k]); for (int k = 0; k < cm.n; k++) drop(MI, cm.p[k]); cs.n = cd.n = cm.n = 0; drop(MESH, cquad); for (u32 v : cv) drop(VIEW, v); for (u32 t : ct) drop(TARGET, t); drop(TEX, cdepth);
    cquad = cdepth = 0; memset(cv, 0, sizeof cv); memset(ct, 0, sizeof ct); step = 0;
  }

  // a frame: e: the camera, how far the models may reach, the time (s), how far the grass does; cover: whether it is drawn
  int off; // (a test: what not to draw: 1 models, 2 near pictures, 4 far chunks, 8 grass)
  void frame(const double* e, int shown, int cover, int n, int bit) {
    double v[6]; memcpy(v, e, 48); e = v; begin(); if (!had) make(); memcpy(eye, e, 24); /* (e is in the arena) */ on = shown; time = e[4]; g->frame++; g->cx = eye[0]; g->cy = eye[1]; g->cz = eye[2]; if (e[3] != g->lo) { g->lo = e[3]; g->nearDirty = 1; }
    for (int k = LEAF; k <= PICS; k++) if (dressed[k]) { dressed[k] = 0; if (k == PICS) each([&](u32 m, int as) { wearShade(m, as); }); else each([&](u32 m, int as) { wearPic(m, as, k); }); }
    if (captured && !stones && pic[STONE] && !step) captured = 0; if ((!captured && pic[LEAF]) || step) capture(n, bit); // (the stones' picture came late: again)
    models(); if (l && pic[LEAF]) grass(shown && cover && !(off & 8), e[5]); if (captured) { stands(); chunks(); } else noPictures(); end();
  }
  void end_() { for (Row<Stand>* R : rows()) hfree(R->p); for (Clump& c : clump) { for (int k = 0; k < c.subs.n; k++) c.subs.p[k].forget(); hfree(c.subs.p); } for (Patch& p : patch) { hfree(p.subs.p); hfree(p.nb.p); } hfree(cd.p); hfree(cs.p); hfree(cm.p); hfree(P); hfree(model); free(); hfree(this); }
};
// n: variants, rich, detail, the atlas's gx, gy, oct, cell; P: the variants; l: no grass 0
static Trees* treesNew(Grove* g, Lawn* l, const i32* n, const Plant* P, double band) {
  Trees* t = fresh<Trees>(); t->g = g; t->l = l; t->nP = n[0]; t->rich = n[1]; t->detail = n[2]; t->gx = n[3]; t->gy = n[4]; t->oct = n[5]; t->cell = n[6]; t->w = t->gx * t->oct * t->cell; t->h = t->gy * t->oct * t->cell; t->band = (float)band; t->shade[2] = 1;
  t->P = (Plant*)halloc(t->nP * sizeof(Plant)); memcpy(t->P, P, t->nP * sizeof(Plant)); t->model = (Many*)halloc(t->nP * 4 * sizeof(Many)); memset(t->model, 0, t->nP * 4 * sizeof(Many)); g->mids = g->twigs = 0; for (int k = 0; k < t->nP; k++) { if (P[k].mid) g->mids |= (u64)1 << k; if (P[k].twigs) g->twigs |= (u64)1 << k; } g->by = !t->detail ? 0 : t->rich ? 20 : 14; /* (m: by what stands that near, a few trees at most) */ g->fresh(); if (l) for (Plot& c : l->P) if (c.on) l->drop(c); if (l) l->unsent(); return t;
}
// ---- what the page calls: a picture has come; the ground's shadow lies elsewhere
EX(foPic) void foPic(Trees* t, int k, u32 tex) { t->pic[k] = tex; t->dressed[k] = 1; }
EX(foShade) void foShade(Trees* t, double x, double z, double span, double on) { const float v[4] = {(float)x, (float)z, (float)span, (float)on}; memcpy(t->shade, v, 16); t->dressed[PICS] = 1; }
}

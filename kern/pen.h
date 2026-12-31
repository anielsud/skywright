// The pen: what the C++ makes, changes and drops in the renderer, written as its own records (gfx/INTERFACE.md, gfx/core/skygfx.h) on one
// tape a frame, which the page hands on as it is (src/gfx/pen.js) and a phone gives straight to sg_frame. A layer is a struct that is a Kit:
// everything it makes goes through its Kit, which has it all on a list, so dropping a layer, hiding it between flights and making it again
// for a new renderer are written once, here. What a layer does itself: make what it needs, change it, drop what it is done with.
//   ids        one space a type, shared with the page while it has layers of its own: taken from it in blocks (idBlock), then used again here
//   materials  by number (kern/mats.h mat::x, their parameters par::x::y); Kit.mat[] has their ids, told once their files are in (stage.h wear, or the page: penMat)
//   data       a mesh's, a texture's or a set's numbers aren't copied where the renderer shares this memory (PEN.far): the record says where
//              they lie, and they must stay there till the frame's records have been read: the arena, reset by begin()
//   shown      only what changes is sent. A drawable starts hidden
#pragma once
#include "record.h"
#include "mats.h"
namespace game {
#ifdef __wasm__
IMPORT(ids) u32 idBlock(int kind, int n);
#else
extern "C" u32 p_ids(int kind, int n); static u32 idBlock(int kind, int n) { return p_ids(kind, n); } // (kern/native/host.cpp: one count for every module that draws, as the page's)
#endif
enum Kind { MESH, TEX, MI, DRAW, SET, TARGET, VIEW, SKIN, MATERIAL, KINDS };
enum Rec : u32 { R_MESH = 0x0101, R_MESH_DATA, R_MESH_DROP, R_TEX = 0x0110, R_TEX_DATA, R_TEX_DROP, R_TEX_MIPS, R_MI = 0x0130, R_PARAM, R_MI_TEX, R_MI_STATE, R_MI_DROP, R_DRAW = 0x0140, R_DRAW_DROP, R_DRAW_MI,
  R_SET = 0x0150, R_SET_DATA, R_SET_COUNT, R_SET_DROP, R_SET_BOX, R_SET_BLOCKS, R_SKIN = 0x0160, R_SKIN_BONES, R_SKIN_DROP, R_SKIN_ON, R_TARGET = 0x0170, R_TARGET_DROP, R_READ, R_VIEW = 0x0180, R_VIEW_DROP, R_VIEW_RENDER, R_CAMERA = 0x0201, R_CLEAR, R_VIEW_LAYERS, R_XFORM = 0x0210, R_VISIBLE = 0x0212, R_RANGE, R_ORDER, R_BOX = 0x0216, R_PARTS = 0x021C, R_CASTS, R_GLOBALS = 0x0220, R_FAR = 0x80000000u };
static const u32 DROP_OF[KINDS] = {R_MESH_DROP, R_TEX_DROP, R_MI_DROP, R_DRAW_DROP, R_SET_DROP, R_TARGET_DROP, R_VIEW_DROP, R_SKIN_DROP, 0x0123};
static const int MOST = 32767; // (instances a set: the renderer's limit)
// vertex attributes: which slot, which buffer, what numbers (kind << 2 | how many - 1), 0 or NORM, bytes between
enum { POSITION = 0, TANGENTS, COLOR, UV0, UV1, BONE_IX, BONE_W, CUSTOM0 = 8 }; enum { F32 = 0, F16 = 4, I8 = 8, U8 = 12, I16 = 16, U16 = 20 }; enum { NORM = 1 };
struct Attr { u8 slot, buf, type, flags; u32 off, stride; };
struct Buf { const void* p; u32 bytes; }; // (a buffer of a mesh)
struct Box { float c[3], h[3]; }; // (centre, half size)
static inline Box boxOf(const float* lo_hi) { Box b; for (int k = 0; k < 3; k++) { b.c[k] = (lo_hi[k] + lo_hi[k + 3]) / 2; b.h[k] = (lo_hi[k + 3] - lo_hi[k]) / 2; } return b; }
// samplers: how a texture is read (the bits as skygfx.h has them; aniso: its log2)
enum { NEAREST = 0, LINEAR = 1 | 8, MIPS = 5 | 8, REPEAT = 1 << 4 | 1 << 6 }; static constexpr u32 aniso(int log2) { return (u32)log2 << 10; }
enum { RGBA8 = 1, SRGBA8 = 2, RGBA16F = 3, RGBA32F = 4, R8 = 5, RG8 = 6, R32F = 7, DEPTH24 = 9, R16F = 10, RG16F = 11 }; enum { ON_TARGET = 1 };
enum { CULL = 1, CAST = 2, HIDDEN = 8 };
enum { IN_VIEW = 1, NEAR_FIRST = 2, WITHIN_FAR = 4, FROM_NEAR = 8 }; // (a drawable's box: Kit::box)
enum { P_CULL = 1, P_FAR = 2, WITHIN = 4, BEYOND = 8, P_LEVELS = 16 }; // (its pieces: Kit::parts. WITHIN, BEYOND: drawn only this near, or only further off)
struct Stretch { u32 from, count; float box[6]; }; // (a run of a mesh's indices and its box: low corner, high corner; with P_LEVELS its level in the top two bits of count)
static const float UNIT[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};

struct Pen {
  Tape t; Row<u32> spare[KINDS]; u32 at[KINDS], end[KINDS]; i32 far, age; Row<u8> up; // (age: a new renderer each; up: a drawable's number -> shown)
  u32 id(int k) { if (spare[k].n) return spare[k].p[--spare[k].n]; if (at[k] == end[k]) { at[k] = idBlock(k, 64); end[k] = at[k] + 64; } return at[k]++; }
  // another renderer: its ids are new, and none of what was made is there any more
  void fresh(int shared) { far = shared; age++; up.n = 0; for (int k = 0; k < KINDS; k++) spare[k].n = at[k] = end[k] = 0; }
  // a record that ends in data: its own words, then the data, or where it lies
  u32* with(u32 op, int words, const void* d, u32 bytes) {
    const int n = (int)((bytes + 3) / 4); if (far && bytes >= 256) { u32* p = t.rec(op | R_FAR, words + 2); p[words] = (u32)(uptr)d; p[words + 1] = (u32)n * 4; return p; } // (in a browser, where an address is a word)
    u32* p = t.rec(op, words + n); if (n) p[words + n - 1] = 0; memcpy(p + words, d, bytes); return p;
  }
};
OF_PLACE(Pen, thePen)
#define PEN ::game::thePen()

struct Kit {
  Row<u32> has[KINDS]; u32 mat[mat::COUNT]; i32 order, bits, casts, parked, age; Row<u32> vis; double n[9]; // (casts: the flight has shadows; n: for the page's count of what a layer sends: Count)
  enum Count { N_DRAWS, N_MESHES, N_TEXTURES, N_SETS, N_MIS, B_MESH, B_TEX, B_SET, N_MOST };
  bool live() const { return age == PEN.age; }
  // ---- a frame's records: begun, what is shown written last
  void begin() { PEN.t.clear(); areset(); if (!live()) { for (auto& r : has) r.n = 0; vis.n = 0; age = PEN.age; } }
  void end() { if (vis.n) { u32* p = PEN.t.rec(R_VISIBLE, 1 + vis.n); p[0] = (u32)vis.n; memcpy(p + 1, vis.p, vis.n * 4); vis.n = 0; } }
  u32 own(int k) { const u32 i = PEN.id(k); has[k].push(i); return i; }
  void drop(int k, u32 i) { if (!i) return; Row<u32>& r = has[k]; for (int q = r.n - 1; q >= 0; q--) if (r.p[q] == i) { r.p[q] = r.p[--r.n]; gone(k, i); return; } }
  void gone(int k, u32 i) { if (k == DRAW) { for (int q = vis.n - 1; q >= 0; q--) if ((vis.p[q] & 0x7fffffff) == i) vis.p[q] = vis.p[--vis.n]; if ((int)i < PEN.up.n) PEN.up.p[i] = 0; } PEN.t.rec(DROP_OF[k], 1)[0] = i; PEN.spare[k].push(i); }
  // all of it, users first (a mesh or a texture something still uses isn't dropped)
  void dropAll() { static const u8 IN[KINDS] = {VIEW, SET, DRAW, SKIN, MI, TARGET, TEX, MESH, MATERIAL}; if (live()) for (const int k : IN) while (has[k].n) gone(k, has[k].p[--has[k].n]); vis.n = 0; for (auto& r : has) r.n = 0; }
  void free() { for (auto& r : has) hfree(r.p); hfree(vis.p); }
  // between two flights: hidden, and as it was after
  void park(bool on) { parked = on; const Row<u32>& d = has[DRAW]; for (int k = 0; k < d.n; k++) if (up(d.p[k])) vis.push(d.p[k] | (on ? 0 : 0x80000000u)); }
  static bool up(u32 d) { return (int)d < PEN.up.n && PEN.up.p[d]; }
  void show(u32 d, bool on) { if (up(d) == on) return; while (PEN.up.n <= (int)d) PEN.up.push(0); PEN.up.p[d] = on; if (!parked) vis.push(d | (on ? 0x80000000u : 0)); }

  // ---- meshes. ix: 16-bit lists (w 4: 32-bit); prim: TRIANGLES, POINTS
  u32 mesh(int verts, const Attr* A, int na, const Buf* B, int nb, const void* ix, int nix, const Box& box, int w = 2, int prim = 4) {
    const u32 id = shell(verts, A, na, nb, nix, w, box, prim); has[MESH].push(id); for (int k = 0; k < nb; k++) fill(id, k, 0, B[k].p, B[k].bytes); fill(id, INDEX, 0, ix, (u32)(nix * w)); return id;
  }
  // one whose data comes later, or in pieces (fill: buffer buf, or INDEX: its corners, from byte `at` on), and which isn't on the Kit's list: its layer drops it (scrap)
  enum { INDEX = 0xff };
  u32 shell(int verts, const Attr* A, int na, int nb, int nix, int w, const Box& box, int prim = 4) { const u32 id = PEN.id(MESH); u32* p = PEN.t.rec(R_MESH, 10 + na * 3); p[0] = id; p[1] = (u32)verts; p[2] = (u32)nix; p[3] = (u32)w / 2 | (u32)prim << 8 | (u32)nb << 16 | (u32)na << 24; memcpy(p + 4, &box, 24); memcpy(p + 10, A, na * 12); n[N_MESHES]++; return id; }
  void fill(u32 mesh, int buf, u32 at, const void* d, u32 bytes) { u32* q = PEN.with(R_MESH_DATA, 4, d, bytes); q[0] = mesh; q[1] = (u32)buf; q[2] = at; q[3] = bytes; n[B_MESH] += bytes; } // (its length: a whole word more isn't part of it)
  void again(u32 mesh, int buf, const void* d, u32 bytes) { fill(mesh, buf, 0, d, bytes); } // (one of its buffers written again)
  static void scrap(u32 mesh) { PEN.t.rec(R_MESH_DROP, 1)[0] = mesh; PEN.spare[MESH].push(mesh); }
  // ---- textures
  u32 texture(int w, int h, int format, int levels = 1, int usage = 0) {
#ifndef __wasm__
    usage &= ~2; // (a page's image straight into it: only on the website, skygfx.h SG_TU_WEB_UPLOAD)
#endif
    const u32 id = own(TEX); u32* p = PEN.t.rec(R_TEX, 5); p[0] = id; p[1] = (u32)w; p[2] = (u32)h; p[3] = 1; p[4] = (u32)format | (u32)levels << 16 | (u32)usage << 24; n[N_TEXTURES]++; return id; }
  void level(u32 tex, int l, int w, int h, const void* d, u32 bytes) { u32* p = PEN.with(R_TEX_DATA, 9, d, bytes); p[0] = tex; p[1] = (u32)l; p[2] = p[3] = p[4] = 0; p[5] = (u32)w; p[6] = (u32)h; p[7] = 1; p[8] = bytes; n[B_TEX] += bytes; } // (one of its smaller sizes)
  void texels(u32 tex, int w, int h, const void* d, u32 bytes) { u32* p = PEN.with(R_TEX_DATA, 9, d, bytes); p[0] = tex; p[1] = p[2] = p[3] = p[4] = 0; p[5] = (u32)w; p[6] = (u32)h; p[7] = 1; p[8] = bytes; n[B_TEX] += bytes; }
  void texelsAt(u32 tex, int x, int y, int w, int h, const void* d, u32 bytes) { u32* p = PEN.with(R_TEX_DATA, 9, d, bytes); p[0] = tex; p[1] = p[4] = 0; p[2] = (u32)x; p[3] = (u32)y; p[5] = (u32)w; p[6] = (u32)h; p[7] = 1; p[8] = bytes; n[B_TEX] += bytes; }
  // what the ground's shaders read of the tunnels and the rock (ground_real.glsl gTables): in its first 24 columns the tunnels' two rows and the rock's bands (rows: those 72, four numbers each), and under them the
  // bands' colours by height, STRATA of them STRATUM m apart from 0 m up, each band run into the next over 8 m: a pixel reads two, not all ten bands. all: made anew, or its bands changed; else only the first three rows
  enum { STRATA = 2048, STRATUM = 2 };
  u32 rockTexture() { return texture(STRATA, 4, RGBA32F); }
  void rockTable(u32 tex, const float* rows, bool all = true) {
    if (!all) { float* d = anew<float>(72 * 4); memcpy(d, rows, 72 * 16); texelsAt(tex, 0, 0, 24, 3, d, 72 * 16); return; }
    float* t = azero<float>(STRATA * 4 * 4); for (int r = 0; r < 3; r++) memcpy(t + r * STRATA * 4, rows + r * 24 * 4, 24 * 16); const float* b = rows + 48 * 4;
    for (int i = 0; i < STRATA; i++) { float* c = t + (3 * STRATA + i) * 4; memcpy(c, b, 12); for (int k = 1; k < 10; k++) { const float f = ((float)(i * STRATUM) - b[k * 4 + 3]) * 0.125f + 0.5f, g = f < 0 ? 0 : f > 1 ? 1 : f; for (int q = 0; q < 3; q++) c[q] += (b[k * 4 + q] - c[q]) * g; } }
    texels(tex, STRATA, 4, t, STRATA * 4 * 16);
  }
  static void mips(u32 tex) { PEN.t.rec(R_TEX_MIPS, 1)[0] = tex; } // (the smaller levels, made from the first)
  static int levels(int side) { return 32 - __builtin_clz((u32)side); }
  // ---- material instances
  u32 mi(int m) { return miOf(mat[m]); }
  u32 miOf(u32 material) { const u32 id = own(MI); u32* p = PEN.t.rec(R_MI, 2); p[0] = id; p[1] = material; n[N_MIS]++; return id; }
  static void tex(u32 mi, int pid, u32 texture, u32 sampler) { u32* p = PEN.t.rec(R_MI_TEX, 4); p[0] = mi; p[1] = (u32)pid; p[2] = texture; p[3] = sampler; }
  static void put(u32 mi, int pid, float a) { PEN.t.param(mi, pid, 1, &a, 1); }
  static void put(u32 mi, int pid, float a, float b) { const float v[2] = {a, b}; PEN.t.param(mi, pid, 2, v, 2); }
  static void put(u32 mi, int pid, float a, float b, float c, float d) { const float v[4] = {a, b, c, d}; PEN.t.param(mi, pid, 4, v, 4); }
  static void put3(u32 mi, int pid, float a, float b, float c) { const float v[3] = {a, b, c}; PEN.t.param(mi, pid, 3, v, 3); }
  static void put4(u32 mi, int pid, const float* v) { PEN.t.param(mi, pid, 4, v, 4); }
  static void put9(u32 mi, int pid, const float* v) { PEN.t.param(mi, pid, 14, v, 9); }
  static void put3(u32 mi, int pid, const float* v) { PEN.t.param(mi, pid, 3, v, 3); }
  // which side of it isn't drawn (0 neither, 1 its back, 2 its front), whether it writes depth and is tested by it; pushed back (or forward) by a slope and a number of steps; least: how clear a texel may be and still be drawn (0: the material's own)
  static void state(u32 mi, int cull, bool writes, bool tests, float slope = 0, float steps = 0, float least = 0) { u32* p = PEN.t.rec(R_MI_STATE, 7); const bool off = slope || steps; p[0] = mi; p[1] = 1 | 2 | 4 | 128 | (off ? 16 : 0) | (least > 0 ? 256 : 0); p[2] = (u32)cull | (u32)writes << 8 | (u32)tests << 16; p[3] = (u32)(cull == 0) << 16; const float f[3] = {slope, steps, least}; memcpy(p + 4, f, 12); }
  // only this of it changed: both its sides drawn; nearer or further by a slope's and a step's worth of depth (GL's signs)
  static u32* only(u32 mi, u32 mask) { u32* p = PEN.t.rec(R_MI_STATE, 7); memset(p, 0, 28); p[0] = mi; p[1] = mask; return p; }
  static void bothSides(u32 mi) { only(mi, 1); }
  static void offset(u32 mi, float slope, float step) { float* f = (float*)only(mi, 16); f[4] = slope; f[5] = step; }
  static void unit3(u32 mi, int pid) { static const float M[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1}; PEN.t.param(mi, pid, 14, M, 9); }
  // ---- drawables: hidden till shown. order, bits: the layer's own unless given
  struct How { int order = -1, bits = 0; bool cast = false, cull = true; u32 from = 0, count = 0xffffffff; const float* at = UNIT; };
  u32 draw(u32 mesh, u32 mi, const How& w) {
    const u32 id = own(DRAW); u32* p = PEN.t.rec(R_DRAW, 23); p[0] = id; p[1] = mesh; p[2] = mi; p[3] = 1; p[4] = w.from; p[5] = w.count;
    p[6] = (u32)(w.bits ? w.bits : bits) | (u32)(w.order < 0 ? order : w.order) << 8 | (u32)((w.cull ? CULL : 0) | HIDDEN | (w.cast && casts ? CAST : 0)) << 16; memcpy(p + 7, w.at, 64); n[N_DRAWS]++; return id;
  }
  u32 draw(u32 mesh, u32 mi) { return draw(mesh, mi, How()); }
  // a see-through one's place among them: `rank`, whatever is further off
  static void rank(u32 draw, int order, int rank) { u32* p = PEN.t.rec(R_ORDER | 1 << 16, 2); p[0] = draw; p[1] = (u32)order | (u32)rank << 16; }
  static void wear(u32 draw, u32 mi) { u32* p = PEN.t.rec(R_DRAW_MI, 2); p[0] = draw; p[1] = mi; }
  static void range(u32 draw, u32 from, u32 count) { PEN.t.range(draw, (int)from, (int)count); }
  static void place(u32 draw, const float* m) { PEN.t.xform(draw, m); }
  static void cast(u32 draw, bool on) { u32* p = PEN.t.rec(R_CASTS, 3); p[0] = 1; p[1] = draw; p[2] = on ? CAST : 0; }
  // its box in the world (low corner, high corner): culled by it (IN_VIEW, and past `far` m: WITHIN_FAR), ranked by how near it is (NEAR_FIRST)
  static void box(u32 draw, const float* b, u32 flags, float far = 0) { const bool f = flags & WITHIN_FAR; u32* p = PEN.t.rec(R_BOX, f ? 9 : 8); p[0] = draw; p[1] = flags; memcpy(p + 2, b, 24); if (f) memcpy(p + 8, &far, 4); }
  static void band(u32 draw, const float* b, float far, float near) { if (near <= 0) { within(draw, b, far); return; } u32* p = PEN.t.rec(R_BOX, 10); p[0] = draw; p[1] = IN_VIEW | FROM_NEAR | (far > 0 ? WITHIN_FAR : 0); memcpy(p + 2, b, 24); p[8] = p[9] = 0; if (far > 0) memcpy(p + 8, &far, 4); memcpy(p + 9, &near, 4); } // (and left out nearer than near m)
  static void within(u32 draw, const float* b, float far = 0) { box(draw, b, far > 0 ? IN_VIEW | WITHIN_FAR : IN_VIEW, far); } // (left out while out of view, or more than far m off; 0: however far)
  // its triangles in n pieces, in the order of its indices, a box each: on their own within `near` m of its box, or what is in view of them (P_CULL), or both (P_FAR), or only those
  // WITHIN or BEYOND near m; pieces up to gap triangles apart drawn as one; levels: the distance theirs change at (P_LEVELS). Where to write them: before the next record
  static Stretch* parts(u32 draw, int n, float near, u32 flags, u32 gap = 0, float levels = 0) { const int k = flags & P_LEVELS ? 1 : 0; u32* p = PEN.t.rec(R_PARTS, 4 + k + n * 8); p[0] = draw; p[1] = (u32)n; memcpy(p + 2, &near, 4); p[3] = flags | gap << 8; if (k) memcpy(p + 4, &levels, 4); return (Stretch*)(p + 4 + k); }
  // ---- bones: `m` 16 numbers each, from the mesh as it was made to where it is in the drawable's own space; whatever is drawn with a skin is put on it (its mesh has BONE_IX, BONE_W)
  u32 skin(int bones) { const u32 id = own(SKIN); u32* p = PEN.t.rec(R_SKIN, 2); p[0] = id; p[1] = (u32)bones; return id; }
  static void bones(u32 skin, const float* m, int n) { u32* p = PEN.with(R_SKIN_BONES, 3, m, (u32)n * 64); p[0] = skin; p[1] = 0; p[2] = (u32)n; }
  static void puts(u32 draw, u32 skin) { u32* p = PEN.t.rec(R_SKIN_ON, 2); p[0] = draw; p[1] = skin; }
  // ---- sets of instances: `texels` x 4 numbers a record, read by the material through its parameter pid
  u32 set(u32 draw, int cap, int texels, int pid, int count, const Box& b) { const u32 id = own(SET); u32* p = PEN.t.rec(R_SET, 13); p[0] = id; p[1] = draw; p[2] = (u32)cap; p[3] = (u32)texels; p[4] = 0; p[5] = (u32)pid; p[6] = (u32)count; memcpy(p + 7, &b, 24); n[N_SETS]++; if (cap > n[N_MOST]) n[N_MOST] = cap; return id; }
  void records(u32 set, int first, int count, int texels, const float* d) { if (!count) return; const u32 bytes = (u32)(count * texels) * 16; u32* p = PEN.with(R_SET_DATA, 3, d, bytes); p[0] = set; p[1] = (u32)first; p[2] = (u32)count; n[B_SET] += bytes; }
  // runs of a set's records with a box each (8 words: first, count, low corner, high corner): what is in view of them drawn, and within far m (0: however far). Before its records: the renderer keeps them from here on
  static void blocks(u32 set, const void* b, int nb, float far = 0) { u32* p = PEN.with(R_SET_BLOCKS, 4, b, (u32)nb * 32); p[0] = set; p[1] = (u32)nb; p[3] = 0; memcpy(p + 2, &far, 4); }
  static void count(u32 set, int k) { u32* p = PEN.t.rec(R_SET_COUNT, 2); p[0] = set; p[1] = (u32)k; }
  static void bounds(u32 set, const Box& b) { u32* p = PEN.t.rec(R_SET_BOX, 7); p[0] = set; memcpy(p + 1, &b, 24); }
  // ---- pictures drawn by the renderer itself: a target, a view of it with a camera
  u32 target(u32 colour, u32 depth = 0) { const u32 id = own(TARGET); u32* p = PEN.t.rec(R_TARGET, 6); p[0] = id; p[1] = colour; p[2] = depth; p[3] = 1; p[4] = p[5] = 0; return id; }
  u32 view(u32 target, int see, bool mips) { const u32 id = own(VIEW); u32* p = PEN.t.rec(R_VIEW, 4); p[0] = id; p[1] = 1; p[2] = target; p[3] = mips ? 2 : 0; p = PEN.t.rec(R_VIEW_LAYERS, 2); p[0] = id; p[1] = (u32)see; p = PEN.t.rec(R_CLEAR, 6); p[0] = id; p[1] = 1; p[2] = p[3] = p[4] = p[5] = 0; return id; }
  static void layers(u32 view, int see) { u32* p = PEN.t.rec(R_VIEW_LAYERS, 2); p[0] = view; p[1] = (u32)see; }
  static void camera(u32 view, const double* at, const double* proj, double near, double far) { u32* p = PEN.t.rec(R_CAMERA, 70); p[0] = view; p[1] = 0; memcpy(p + 2, at, 128); memcpy(p + 34, proj, 128); const double nf[2] = {near, far}; memcpy(p + 66, nf, 16); }
  static void global(u32 view, int slot, float a, float b, float c, float d) { u32* p = PEN.t.rec(R_GLOBALS | view << 16, 6); const float v[4] = {a, b, c, d}; p[0] = 1; p[1] = (u32)slot; memcpy(p + 2, v, 16); } // (a view's own)
  static void once(u32 view) { u32* p = PEN.t.rec(R_VIEW_RENDER, 2); p[0] = view; p[1] = 0; }
};
// a drawable with its set of instances, which grows when it's short
struct Many {
  u32 mi, d, set; i32 cap, n;
  void need(Kit& K, int k, int texels, int pid, double spare = 1.3, int least = 64) {
    if (k <= cap) return; K.drop(SET, set); int c = (int)__builtin_ceil(k * spare); cap = c < least ? least : c > MOST ? MOST : c; set = K.set(d, cap, texels, pid, 0, {{0, 0, 0}, {1, 1, 1}}); n = 0;
  }
  void fill(Kit& K, const float* rec, int k, const void* blocks, int nb, const Box& b, int texels, int pid) { need(K, k, texels, pid); if (nb) K.blocks(set, blocks, nb); K.records(set, 0, k, texels, rec); count(K, k); K.bounds(set, b); }
  void count(Kit& K, int k) { if (k != n) { K.count(set, k); n = k; } }
  void drop(Kit& K) { K.drop(SET, set); K.drop(DRAW, d); K.drop(MI, mi); *this = {}; }
};
// ---- what the page calls for any layer (src/gfx/pen.js). O: where the frame's records are, their words, how many; then the layer's counts
EX(penFresh) void penFresh(int shared) { PEN.fresh(shared); }
EX(penIs) void penIs(Kit* K, int order, int bits, int casts) { K->order = order; K->bits = bits; K->casts = casts; }
EX(penMat) void penMat(Kit* K, int m, u32 id) { K->mat[m] = id; }
EX(penBegin) void penBegin(Kit* K) { K->begin(); }
EX(penPark) void penPark(Kit* K, int on) { K->begin(); K->park(on); K->end(); }
EX(penDrop) void penDrop(Kit* K) { K->begin(); K->dropAll(); }
static double told[16];
EX(penTape) double* penTape(Kit* K) { static Kit NONE; if (!K) K = &NONE; /* (one that is gone: its last records) */ told[0] = (double)(uptr)PEN.t.w; told[1] = PEN.t.n; told[2] = PEN.t.count; memcpy(told + 3, K->n, sizeof K->n); told[12] = K->has[DRAW].n; told[13] = K->has[MESH].n; memset(K->n, 0, sizeof K->n); return told; }
}

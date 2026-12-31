// What the houses' and the city's walls are drawn with (kern/cityDraw.h, kern/homes.h): the facade programs' material instances, their pictures
// (the page's: src/gfx/layers/wallPics.js) and the hour's numbers (which windows are lit, how brightly: src/buildings.js updateBuildingLights).
//   lean   facade_lean, furn_lean: one output each, day and night, over the lean atlas (src/gfx/layers/leanAtlas.js)
//   full   building_low: what damage carves, High's roof furniture
#pragma once
#include "pen.h"
namespace game {
struct Stage; struct Soil;
struct Walled : Kit {
  Stage* S; Soil* of; // (the World's ground and sky, scene.h: as its layer was made)
  enum Pic { SOLID, COLOURS, DATA, HOLES, MEAN, FACADES, CODES, LEAN, LCODES, PICS }; // (SOLID: the packed atlas, High's roof furniture only; HOLES: the damage table)
  enum Wall { CARVED, EITHER, PLAIN, GROUND, CUT, WHOLE, WALLS }; // (made in this order, which is Filament's for two drawables of one ranked place: the walls before the ground floors they stand on)
  enum Num { NIGHT, LIT, SHARE, GLOW, DAY, NUMS };
  struct Dress { u32 mi; bool lean; float cut; u32 seen[NUMS]; }; // (seen: which of the numbers it has; cut: alpha under this isn't there)
  static const u32 LEAN_S = MIPS | REPEAT | aniso(3); // (as many as facade_lean.mat's ANI)
  u32 pic[PICS], blank, blank8, clean, grit, gritHow, slant; i32 tier; Dress wall[WALLS]; float num[NUMS][4]; u32 ver[NUMS]; // (slant: the atlases' sampler, the tier's anisotropy in it)
  static int wallMat(int tier, int w) {
    static const int M[3][WALLS] = {{mat::building_low_dd, mat::facade_lean, mat::facade_lean_p, mat::facade_lean_gf, mat::facade_lean_cut, mat::facade_lean_fu}, {mat::building_low_dd, mat::facade_lean_m, mat::facade_lean_p_m, mat::facade_lean_gf_m, mat::facade_lean_cut_m, mat::facade_lean_fu_m},
      {mat::building_low_dd, mat::facade_lean_r, mat::facade_lean_p_r, mat::facade_lean_gf_r, mat::facade_lean_cut_r, mat::facade_lean_fu_r}}; return M[tier < 2 ? tier : 2][w];
  }
  static int farMat(int tier, bool night) { return night ? (tier ? mat::far_city_low_r_n : mat::far_city_low_n) : tier ? mat::far_city_low_r : mat::far_city_low; } // (night: its windows lit)
  void blanks() { static const float Z[4] = {0, 0, 0, 0}; blank = texture(1, 1, RGBA32F); texels(blank, 1, 1, Z, 16); blank8 = texture(1, 1, RGBA8); texels(blank8, 1, 1, Z, 4); static const u32 W = 0xffffffff; clean = texture(1, 1, RGBA8); texels(clean, 1, 1, &W, 4); }
  // the dirt on the walls near by, once its picture is there (a city's: tools/bake/streetgrit.py)
  void worn(u32 t, u32 how) { if (t == grit) return; grit = t; gritHow = how; for (Dress& d : wall) if (d.lean && d.mi) dirt(d.mi); }
  void dirt(u32 m) const { tex(m, par::facade_lean::atlas2, grit ? grit : clean, grit ? gritHow : NEAREST); }
  void dressWall(int w) {
    Dress& d = wall[w]; d = {}; d.mi = mi(wallMat(tier, w)); if (w == CARVED) { full(d.mi, true); d.cut = 0.5f; return; } namespace p = par::facade_lean; d.lean = true;
    tex(d.mi, p::atlasA, pic[LEAN], LEAN_S); dirt(d.mi); tex(d.mi, p::lcodes, pic[LCODES], NEAREST); tex(d.mi, p::tFacU, pic[FACADES], NEAREST);
  }
  void full(u32 m, bool cut) const { // (cut: with holes, by its atlas's alpha or by damage)
    namespace p = par::building_low; tex(m, p::map, pic[cut ? COLOURS : SOLID], cut ? slant : MIPS | aniso(1)); tex(m, p::tData, cut ? pic[DATA] : blank8, cut ? slant : NEAREST); tex(m, p::tDmg, cut ? pic[HOLES] : blank, NEAREST);
    tex(m, p::tAvg, pic[MEAN], NEAREST); tex(m, p::tFacU, pic[FACADES], NEAREST); tex(m, p::codes, pic[CODES], NEAREST); unit3(m, p::mapTransform);
  }
  // the hour's: glow (how brightly a lit window shines), day, dark (0..1), lit (4), share (4: how many are, of what kind). true: something changed
  bool hours(const double* a) {
    const double t = clampd((a[2] - 0.3) / 0.3, 0, 1), lamps = a[7] * 0.1 * (t * t * (3 - 2 * t)) * a[0]; // (lamps: the street lamps' glow on the walls' feet)
    const float v[NUMS][4] = {{(float)a[1], (float)a[2], (float)a[0], (float)lamps}, {(float)a[3], (float)a[4], (float)a[5], (float)a[6]}, {(float)a[7], (float)a[8], (float)a[9], (float)a[10]}, {(float)a[0], (float)a[0], (float)a[0], 0}, {(float)a[1], (float)a[2], 0, 0}};
    bool any = false; for (int k = 0; k < NUMS; k++) if (!ver[k] || differ(v[k], num[k], 4)) { memcpy(num[k], v[k], 16); ver[k]++; any = true; } return any;
  }
  // what of them it hasn't had
  void keep(Dress& d) {
    const bool first = !d.seen[LIT]; auto due = [&](int k) { if (d.seen[k] == ver[k]) return false; d.seen[k] = ver[k]; return true; };
    if (d.lean) { namespace p = par::facade_lean; if (due(NIGHT)) put4(d.mi, p::lean, num[NIGHT]); if (due(LIT)) put4(d.mi, p::uLit, num[LIT]); if (due(SHARE)) put4(d.mi, p::uProf, num[SHARE]); return; }
    namespace p = par::building_low; if (first) put3(d.mi, p::diffuse, 1, 1, 1); if (due(GLOW)) put3(d.mi, p::emissive, num[GLOW][0], num[GLOW][1], num[GLOW][2]); if (due(DAY)) put(d.mi, p::bld, num[DAY][0], num[DAY][1], d.cut, 1); if (due(LIT)) put4(d.mi, p::uLit, num[LIT]); if (due(SHARE)) put4(d.mi, p::uProf, num[SHARE]);
  }
  // the far city's windows, lit, have the same hour (seen: what of it that instance has had)
  void keepFar(u32 m, u32* seen) { namespace p = par::far_city_low; const u32 at[3] = {p::lean, p::uLit, p::uProf}; static const int K[3] = {NIGHT, LIT, SHARE}; for (int k = 0; k < 3; k++) if (seen[k] != ver[K[k]]) { seen[k] = ver[K[k]]; put4(m, at[k], num[K[k]]); } }
  // the photograph on the far city's relief: q: where the two pictures lie (a corner, 1 / the side), then what they are multiplied by and how much of their colour stays; how much wall is seen, and how bright
  struct Photo { float q[4][4]; u32 pic[4]; };
  void photoFar(u32 m, Photo& had, const Photo& p) {
    namespace P = par::far_city_low; bool pics = false; for (int k = 0; k < 4; k++) pics = pics || had.pic[k] != p.pic[k]; if (!pics && !differ(had.q[0], p.q[0], 16)) return; had = p;
    if (pics) { tex(m, P::satHi, p.pic[0], p.pic[1]); tex(m, P::satFar, p.pic[2], p.pic[3]); } put3(m, P::satHiR, p.q[0][0], p.q[0][1], p.q[0][2]); put3(m, P::satFarR, p.q[1][0], p.q[1][1], p.q[1][2]); put4(m, P::photo, p.q[2]); put3(m, P::walls, p.q[3][0], p.q[3][1], p.q[3][2]);
  }
  // and its streets under their lamps, once their picture is whole (stage.h): at: where it lies; k: how bright
  struct Lit { float at[4], k; u32 pic, how; };
  void litFar(u32 m, Lit& had, const Lit& p) { namespace P = par::far_city_low; if (!differ(&had, &p, sizeof p / 4)) return; if (had.pic != p.pic || had.how != p.how) tex(m, P::litTex, p.pic, p.how); had = p; put4(m, P::litAt, p.at); put3(m, P::lit, p.k, p.k * 0.86f, p.k * 0.66f); }
  void undress() { memset(wall, 0, sizeof wall); blank = blank8 = 0; memset(ver, 0, sizeof ver); } // (none of it made)
};
// the city's vertex (cityDraw.h LAY), a buffer each: position i16 x 4 (16 a metre), its frame i8 x 4, uv half x 2, colour, atlas, damage u8 x 4. uv1
// over uv0's bytes: the lean programs' vertex stage writes it, nothing reads it, and Filament says so of every mesh without one
static const Attr CITY_AT[7] = {{POSITION, 0, I16 | 3, 0, 0, 8}, {TANGENTS, 1, I8 | 3, NORM, 0, 4}, {UV0, 2, F16 | 1, 0, 0, 4}, {CUSTOM0, 3, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 4, U8 | 3, 0, 0, 4}, {CUSTOM0 + 2, 5, U8 | 3, 0, 0, 4}, {UV1, 2, F16 | 1, 0, 0, 4}};
enum { DAMAGE = 5, DMG_GONE = 255 }; // (its buffer; a vertex's byte there: 0 whole, a slot of the damage table, gone)
}

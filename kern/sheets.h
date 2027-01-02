// The new ground's squares drawn (squares.h, squareStream.h; the page's side: src/gfx/layers/squares.js): each square that is shown is one mesh,
// its corners the numbers it is stood on by, in one draw whatever is in it (squares_low.mat: what a kind looks like is a column of a texture made
// from KINDS here); a near one its kerbs' and lines' strips over it. A near one's mesh has the far triangles too, after its own, over the same points: once it is up, near or far is which
// stretch of it is shown, and nothing is sent; before that it is drawn from its far block. Where shadows are cast, what is built is a draw of its own, which casts.
// Its water is drawn with the sea (waters.h). Where the squares end, the old ground starts at a height of its own: a bank between the two, from under the
// lower to the higher (rim), so there is no gap to see through.
// Those drawn far are joined (Joint): SIDE x SIDE of them are one mesh, laid from their far blocks, a draw for each run of neighbours in view (pen.h parts) where each square on its own
// was one. What is laid is every square there that is in, whichever way it is drawn: one that turns near is only left out of the pieces, one that turns far is put back, nothing sent but
// their list. The banks of a joint's squares are one mesh too, laid again in the frame one comes or goes. A square come since is drawn from a mesh of its own till its joint is laid again: once nothing more has come of it for a while, one joint a frame.
#pragma once
#include "track.h"
#include "pen.h"
#include "squares.h"
#include "groundShade.h"
#include "mirrored.h"
#include "shed.h"
#include "tubes.h"
namespace game {
struct Sheets : Kit {
  // what the page fills in each frame (src/gfx/layers/squares.js, in this order): the photograph's numbers, the near picture's place and the far
  // one's, the land cover's, the light; then the pictures and how each is read
  struct Feed { float sun[4], sat[4], cliff[4], wb[4], hiR[4], rock[9][4], farR[4], cover[4], fade[4], light[4]; u32 hi[2], far[2], land[2], grain[2], pave[2], gravel[2], slabs[2], shade[2], grit[2], turf[2]; float bands[10][4], hills[4]; u32 close[2]; float closeR[4], closeK, wet; }; // (close: the photograph in tiles round the camera, src/nearPhoto.js: the picture, how it is read; closeR: what of it is in, x0, z0, x1, z1; closeK: one over its side; wet: rain on what is paved, 0 to 1; bands: the rock's, by height; shade, hills: the hills' shadow, where it lies and how much of it is drawn. light: the lamps', 1 a place that is no city, 1 a desert, 1 the islands)
  struct Rim { i32 x, z; float h, old; i32 side; float out; }; // (cm in the square; the new ground's height and the old's there, m, and the old's OUT further out)
  static constexpr double OUT = 4;
  struct One { u32 uid, mesh, strips, d, cast, ds, df, on, open, dfo, tube, dt; u8 need, rimmed, got, tubed; Rim* bank; i32 nb; }; // (uid: of the block its own mesh is made from, 0 none; need: its sides with the old ground beyond them, a bit each (ends); rimmed: those its bank is asked for; got: those it has; bank: the points of it, nb of them; df: a near one's far triangles; open, dfo: the open land of d and df, where that has a program of its own: OPEN; on: it is drawn, from its own mesh or its joint's)
  static constexpr int SIDE = 4, ALL = SIDE * SIDE, REST = 15, WORTH = 240, GAP = 1500; // (a joint is laid again once its squares drawn on their own have cost WORTH draws, and none has come for REST frames, or they have cost four times that; GAP: so many triangles out of view are drawn rather than another draw begun)
  // uid: the far block each square was laid from, 0 none; from, count: where its corners are in the mesh, and those of its open land (the second; none where that isn't drawn on its own); in: a bit each that is drawn from here, as the renderer has it; now: as it is to have it; miss: how many
  // are drawn far from meshes of their own; had, still, since: that a frame ago, for how many frames it has been so, and how many draws they have cost since there were any; live: a square of it is still in; sort: which of the GROUPS each is of; b: its banks, in, now: whose
  enum { NEAR_PIC, FAR_PIC, LAND, STRIP = 4, LAND_STRIP, OPEN, NMI = OPEN + 4, GROUPS = STRIP, SORTS = GROUPS * 2 }; // (LAND: + these two: the land round a city, in a city's index (squares.h Slot 16): it looks as a place that is no city does, but paved where the land cover says so. What is one mesh is a draw for each of the GROUPS it has. OPEN: + one of those: its open land (squares.h P_SOFT), where that has a program of its own, every place but a city: squares_low.mat SQ_OPEN. SORTS: the GROUPS, then the open land of each)
  struct Banks { u32 mesh, d[GROUPS]; u64 in, now; }; // (in, now: which sides of which squares it has, is to have: 4 bits a square)
  struct Joint { u32 mesh, d[SORTS], uid[ALL], from[2][ALL], count[2][ALL], in, now; u8 sort[ALL]; i32 miss, had, still, owed; u8 live; Banks b; };
  Feed now, was; One* at; Joint* js; squares::Slot* of; i32 n, ja, jc, jn, jm, laid, first, drawn, tris; u32 kinds, landKinds, mis[NMI], blank, rock; bool paved, mixed; Row<Rim> rims; GroundShade* gs;
  // the race circuit near by (track.h): a mesh a part, what lies flat a draw, what stands on it another; wear: their two materials; shown as far off as the strips are
  struct Lap { u32 mesh, d[2]; }; const ::Track *track, *lapped; u32 trackPic[3][2], hadPic[3][2], wear[2], dot; Lap* laps; i32 nl; float wore[2];
  // the insides of a city's tunnels (tubes.h): a mesh a near square that has any (One tube, drawn by dt; tubed: looked for), one a frame, once its lamps are in
  u32 tubePic[2], tubeHad[2], tubeMi; bool tubeNow;
  i32 rimOf, seen, banked; // (banked: how many times a joint's banks have been laid; seen: the count of changes of what is drawn, + 1, that the sides are of)

  // a place that is no city: its surfaces as its baked roads had them (streets, scene.h): the colour, and how much of which grain (+ 2 the gravel's, + 4 the slabs', + 6 slabs laid one by one; 20 a wall of laid stones)
  // Its tunnels (TUBE, FLOOR, LAMP) are lit as those roads' were, by the day and not from within as New York's are: glow
  struct Land { u8 kind; float rgb[3], grain, glow = 0; };
  static void landed(float* t, bool desert, bool coral) {
    namespace q = squares; const Land L[] = {{q::ROAD, {.1022f, .1022f, .1070f}, 1}, {q::DECK, {.1022f, .1022f, .1070f}, 1}, {q::WALK, {.277f, .245f, .221f}, 7}, {q::KERB, {.38f, .37f, .36f}, 0}, {q::WHITE, {.838f, .838f, .838f}, 0}, {q::YELLOW, {.775f, .604f, .119f}, 0}, {q::PAVERS, {.392f, .323f, .246f}, 5}, {q::BALLAST, {.0762f, .0612f, .0482f}, 3}, {q::TUBE, {.156f, .150f, .133f}, 0}, {q::FLOOR, {.1022f, .1022f, .1070f}, 1}, {q::LAMP, {1, 1.16f, 1.5f}, 0, 3},
      desert ? Land{q::SAND, {.332f, .231f, .138f}, 3} : coral ? Land{q::SAND, {.578f, .456f, .271f}, 3} : Land{q::SAND, {.352f, .305f, .231f}, 3}, {q::GRAVEL, {.280f, .245f, .165f}, 3}, desert || coral ? Land{q::STONE, {.235f, .215f, .185f}, .8f} : Land{q::STONE, {.246f, .216f, .186f}, 20}}; // (q::, each: other headers have a FLOOR and a STONE of their own, which come first. The last: the Alps' walls of light stone, stood.h MASONRY)
    for (const Land& l : L) { memcpy(t + l.kind * 4, l.rgb, 12); t[(q::NLOOK + l.kind) * 4] = l.grain; t[(q::NLOOK + l.kind) * 4 + 2] = l.glow; }
  }
  void rocks() { const bool made = !rock; if (made) rock = rockTexture(); if (!made && !differ(now.bands[0], was.bands[0], 40)) return; float* t = azero<float>(24 * 3 * 4); memcpy(t + 24 * 2 * 4, now.bands, sizeof now.bands); rockTable(rock, t); }
  void look(u32 m, bool strip, bool far, bool land) {
    namespace P = par::squares_low; const Feed& f = now; const u32* pic = far ? f.far : f.hi;
    put3(m, P::satSun, f.sun); put4(m, P::sat, f.sat); put4(m, P::satCliff, f.cliff); put4(m, P::satWB, f.wb); put4(m, P::satHiR, far ? f.farR : f.hiR); for (int k = 0; k < 9; k++) put4(m, P::rockK + k, f.rock[k]);
    put4(m, P::far, f.fade); put(m, P::lamp, f.light[0]); theMirrored().lamp = f.light[0]; put(m, P::wet, f.wet); put3(m, P::coverR, f.cover); { const u32* g = !land && f.grit[0] ? f.grit : f.grain; tex(m, P::tDet, g[0], g[1]); } tex(m, P::satHi, pic[0], pic[1]); tex(m, P::coverTex, f.land[0], f.land[1]); if (strip) return; if (land && mixed) { tex(m, P::satFar, f.far[0], f.far[1]); put4(m, P::satFarR, f.farR); } if (land) { tex(m, P::tGravel, f.gravel[0], f.gravel[1]); tex(m, P::tSlab, f.slabs[0], f.slabs[1]); tex(m, P::gTables, rock, NEAREST); put4(m, P::sTile, f.hills); tex(m, P::shadowTex, f.shade[0], f.shade[1]); if (!mixed) { tex(m, P::tGrit, f.turf[0], f.turf[1]); const bool c = f.close[0] != 0; static const float NIL[4] = {}; tex(m, P::tClose, c ? f.close[0] : f.hi[0], c ? f.close[1] : f.hi[1]); put4(m, P::closeR, c ? f.closeR : NIL); put(m, P::closeK, f.closeK); } } if (paved && !f.light[1]) { tex(m, P::paveA, f.pave[0], f.pave[1]); tex(m, P::tGrit, f.turf[0], f.turf[1]); }
  }
  // the buildings' shade: what was drawn of it (scene.h shades), to the renderer; and where it lies. None where shadows are cast
  void shades(bool lost) {
    if (!gs) return; GroundShade& g = *gs; if (lost) g.tex = 0; if (!kinds) return;
    if (!g.tex) { g.high = texture(GroundShade::PX, GroundShade::PX, RG16F); texels(g.high, GroundShade::PX, GroundShade::PX, azero<u16>(GroundShade::PX * GroundShade::PX * 2), GroundShade::PX * GroundShade::PX * 4); g.tex = texture(GroundShade::PX, GroundShade::PX, RG8); u8* z = azero<u8>(GroundShade::PX * GroundShade::PX * 2); texels(g.tex, GroundShade::PX, GroundShade::PX, z, GroundShade::PX * GroundShade::PX * 2); for (int k = 0; k < NMI; k++) if (mis[k]) tex(mis[k], par::squares_low::shadeTex, g.tex, LINEAR | REPEAT); g.was[0] = -1; if (g.ready) { g.ready = false; memset(g.t, 0, sizeof g.t); g.full = false; g.nTo = 0; } g.ready = true; }
    for (int k = 0; k < g.nTo; k++) { const auto& r = g.to[k]; texelsAt(g.tex, r.k % GroundShade::N * GroundShade::T, r.k / GroundShade::N * GroundShade::T, GroundShade::T, GroundShade::T, r.px, sizeof r.px); texelsAt(g.high, r.k % GroundShade::N * GroundShade::T, r.k / GroundShade::N * GroundShade::T, GroundShade::T, GroundShade::T, r.up, sizeof r.up); } g.nTo = 0;
    if (differ(g.K, g.was, 4)) { memcpy(g.was, g.K, 16); for (int k = 0; k < NMI; k++) if (mis[k]) put4(mis[k], par::squares_low::shadeK, g.K); global(0, 30, (float)g.high, g.K[3], 0, 0); }
  }
  void start() {
    using namespace squares; first = 1; paved = now.pave[0] != 0; kinds = texture(NLOOK, 2, RGBA32F); float* t = anew<float>(NLOOK * 8);
    for (int k = 0; k < NLOOK; k++) { const squares::Kind& q = squares::KINDS[k == LOT ? GROUND : k]; float *a = t + k * 4, *b = a + NLOOK * 4; a[0] = q.rgb[0]; a[1] = q.rgb[1]; a[2] = q.rgb[2]; a[3] = q.rough; b[0] = q.grain; b[1] = k == LOT ? 2 : q.flags & SOFT ? 1 : q.flags & LAID ? 3 : q.on == ON_SAND ? -1 : 0; b[2] = q.glow; b[3] = q.under; if (!now.light[1]) b[0] += k == WALK ? 2 : k == ROAD || k == DECK || k == squares::FLOOR || q.flags & LINE ? 4 : 6; } if (now.light[1]) landed(t, now.light[2] != 0, now.light[3] != 0); texels(kinds, NLOOK, 2, t, NLOOK * 32); if ((mixed = !now.light[1] && MAP.has & 16)) { float* u = anew<float>(NLOOK * 8); memcpy(u, t, NLOOK * 32); for (int k = 0; k < NLOOK; k++) u[(NLOOK + k) * 4] = squares::KINDS[k == LOT ? GROUND : k].grain; landed(u, false, false); static const int ON[] = {ROAD, DECK, squares::FLOOR, WHITE, YELLOW}; for (const int k : ON) memcpy(u + k * 4, t + k * 4, 12); memcpy(u + (NLOOK + LOT) * 4, u + (NLOOK + GROUND) * 4, 16); memcpy(u + LOT * 4, u + GROUND * 4, 16); /* (round a city the lots between its streets are open land like the rest) */ /* (what runs on over the border has the city's colours: a bridge is one tarmac from end to end) */ landKinds = texture(NLOOK, 2, RGBA32F); texels(landKinds, NLOOK, 2, u, NLOOK * 32); /* (its own: a texture's numbers are read later, where they lie) */ }
    const bool rain = mat[mat::squares_pave_wet] != 0; if (rain) { theMirrored().clear(); blank = texture(1, 1, RGBA8); texels(blank, 1, 1, azero<u8>(4), 4); } /* (what is paved mirrors what stands over it: mirrored.h) */
    const auto dress_ = [&](u32 m, bool land) { tex(m, par::squares_low::kinds, land ? landKinds : kinds, NEAREST); }; for (int k = 0; k < OPEN; k++) { const bool land = ofLand(k); if (land && !mixed) { mis[k] = 0; continue; } mis[k] = mi(rain ? k >= STRIP ? mat::squares_strip_wet : land ? mat::squares_town_pave_wet : mat::squares_pave_wet : k >= STRIP ? mat::squares_strip : land ? paved ? mat::squares_town_pave : mat::squares_town : now.light[1] ? mat::squares_land : paved ? mat::squares_pave : mat::squares_low); dress_(mis[k], land); if (k >= STRIP) offset(mis[k], -1, -4); if (rain) theMirrored().add(mis[k], blank); }
    for (int k = 0; k < GROUPS; k++) { const bool land = ofLand(k); u32& m = mis[OPEN + k] = 0; const int as = now.light[1] ? mat::squares_land_open : paved ? mat::squares_town_pave_open : mat::squares_town_open; if (!mat[as] || (now.light[1] ? land : !(land && mixed))) continue; m = mi(as); dress_(m, land); }
  }
  void clear(One& o, bool all = true) { drop(DRAW, o.dt); drop(MESH, o.tube); drop(DRAW, o.dfo); drop(DRAW, o.open); drop(DRAW, o.df); drop(DRAW, o.ds); drop(DRAW, o.cast); drop(DRAW, o.d); drop(MESH, o.strips); drop(MESH, o.mesh); const One w = o; o = {}; if (all) hfree(w.bank); else { o.bank = w.bank; o.nb = w.nb; o.rimmed = w.rimmed; o.got = w.got; o.need = w.need; } }
  static bool ofLand(int k) { return k == LAND_STRIP || (k >= LAND && k < STRIP) || k >= OPEN + LAND; }
  // which picture a square has: the near one's place is all round it, or the far one. The land round a city has both, and goes from the one into the other as the ground without squares does (squares_low.mat photoAt)
  bool farPic(i32 a, i32 c) const { if (land(a, c)) return false; const Feed& f = now; const float u = (float)((a + .5) * squares::SIDE_M - f.hiR[0]) * f.hiR[2], v = (float)((c + .5) * squares::SIDE_M - f.hiR[1]) * f.hiR[2]; return !(u > .008f && v > .008f && u < .992f && v < .992f); }
  // which of the groups it is of
  int groupOf(i32 a, i32 c) const { return (farPic(a, c) ? FAR_PIC : NEAR_PIC) + (land(a, c) ? LAND : 0); } bool land(i32 a, i32 c) const { const squares::Slot* s = mixed ? squares::slot(a, c) : 0; return s && s->is & 16; }
  void make(One& o, const squares::Head& h) {
    using namespace squares; const u8* b = (const u8*)&h; o.uid = h.uid; const u32 all = (u32)h.part[P_SEA] * 3, flat = (u32)h.part[P_BUILT] * 3, too = h.far ? 0 : (u32)h.fpart[P_SEA] * 3; if (!all && !too) return;
    const Attr A[2] = {{POSITION, 0, (u8)(U16 | (h.way ? 3 : 2)), 0, 0, 8}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const V* at_ = (const V*)(b + h.pos); if (h.way) { V* w = anew<V>(h.nv); memcpy(w, at_, h.nv * 8); for (int i = 0; i < h.nv; i++) w[i].k = ((const u16*)(b + h.way))[i]; at_ = w; } const Buf B[2] = {{at_, (u32)h.nv * 8 - (h.way ? 0 : 2)}, {b + h.nrm, (u32)h.nv * 4}}; // (the shader's fourth number: squares.h Ways)
    const float up = .01f * h.up, y0 = (float)((h.lo - h.y0) / h.up), y1 = (float)((h.hi - h.y0) / h.up), half = SIDE_CM / 2.f; const Box box = {{half, (y0 + y1) / 2, half}, {half, (y1 - y0) / 2 + 1, half}};
    const float M[16] = {.01f, 0, 0, 0, 0, up, 0, 0, 0, 0, .01f, 0, (float)(h.a * SIDE_M), h.y0 / 100.f, (float)(h.c * SIDE_M), 1};
    o.mesh = mesh((int)h.nv, A, 2, B, 2, b + h.ix, (int)(too ? (u32)(h.nt + h.nf) * 3 : all), box, h.wide ? 4 : 2); const Feed& f = now; const int g = groupOf(h.a, h.c); const u32 m = mis[g], mo = mis[OPEN + g];
    How w; w.at = M; if (too) { w.from = (u32)h.nt * 3; const u32 so = mo ? (u32)h.fpart[P_HARD] * 3 : 0; if (so) { w.count = so; o.dfo = draw(o.mesh, mo, w); } w.from += so; w.count = too - so; if (w.count) o.df = draw(o.mesh, m, w); w.from = 0; } if (!all) return; const bool throws = casts && (f.light[1] || land(h.a, h.c)); /* (a city's cast none yet) */ const bool two = throws && !h.far && all > flat && flat; const u32 soft = mo ? (u32)h.part[P_HARD] * 3 : 0; if (soft) { w.count = soft; o.open = draw(o.mesh, mo, w); } w.from = soft; w.count = (two ? flat : all) - soft; if (throws && !h.far && !flat) w.cast = true; if (w.count) o.d = draw(o.mesh, m, w); if (two) { w.from = flat; w.count = all - flat; w.cast = true; o.cast = draw(o.mesh, m, w); }
    if (h.sni) { static const Attr S[2] = {{POSITION, 0, F32 | 2, 0, 0, 16}, {CUSTOM0, 0, I8 | 3, 0, 12, 16}}; const Buf Q = {b + h.spos, (u32)h.snv * (u32)sizeof(SV)}; o.strips = mesh((int)h.snv, S, 2, &Q, 1, b + h.six, (int)h.sni, box, h.swide ? 4 : 2); How s; s.at = M; o.ds = draw(o.strips, mis[land(h.a, h.c) ? LAND_STRIP : STRIP], s);
      const float wb[6] = {(float)(h.a * SIDE_M), h.lo / 100.f, (float)(h.c * SIDE_M), (float)((h.a + 1) * SIDE_M), h.hi / 100.f, (float)((h.c + 1) * SIDE_M)}; within(o.ds, wb, f.fade[2] + 1 / f.fade[3]); }
  }
  // the next square drawn whose outer edges have no bank yet: points along them, 10 m apart or less, for the page to put the old ground's height to.
  // How many (at rims); 0: none
  int rim() {
    using namespace squares; const Map& Q = MAP; if (of != Q.s || !live()) return 0;
    for (int k = 0; k < n; k++) {
      One& o = at[k]; if (!o.on || !(o.need & ~o.rimmed)) continue; o.rimmed = o.need; const Slot& s = Q.s[k]; const squares::Head* h = s.n ? s.n : s.f; if (!h) continue; const u8* b = (const u8*)h; const V* v = (const V*)(b + h->pos); rims.n = 0; rimOf = k; areset();
      for (int e = 0; e < 4; e++) {
        if (!(o.need >> e & 1)) continue; u8* got = azero<u8>(h->nv); struct P { i32 t, y; }; P* p = anew<P>(h->nv); int m = 0;
        for (int t = 0; t < h->part[P_SEA + 1]; t++) { if (t >= h->part[P_BUILT] && t < h->part[P_SEA]) continue; for (int q = 0; q < 3; q++) { const u32 i = h->wide ? ((const u32*)(b + h->ix))[t * 3 + q] : ((const u16*)(b + h->ix))[t * 3 + q]; const V& c = v[i]; if (got[i] || (e < 2 ? c.x : c.z) != (e & 1 ? SIDE_CM : 0)) continue; got[i] = 1; const P w = {e < 2 ? c.z : c.x, (i32)h->cm(c.y)}; int j = m++; for (; j && p[j - 1].t > w.t; j--) p[j] = p[j - 1]; p[j] = w; } }
        for (int i = 0; i < m; i++) { const P& A = p[i]; const bool end = i == m - 1; const P& B = p[end ? i : i + 1]; const int cut = end ? 1 : (B.t - A.t + 999) / 1000; for (int q = 0; q < cut; q++) { const double f = (double)q / cut; const i32 t = A.t + (i32)jround((B.t - A.t) * f), w = e & 1 ? SIDE_CM : 0; rims.push({e < 2 ? w : t, e < 2 ? t : w, (float)((A.y + (B.y - A.y) * f) * .01), 0, e, 1e9f}); } }
      }
      if (rims.n) return rims.n;
    }
    return 0;
  }
  // the sides of a square beyond which the old ground is drawn: those with no square of the index there; out of a city, where the ground is steep, also those with one that isn't drawn now, at
  // the edge of what is seen. (There the two grounds are metres apart, and what shows between them is the sky)
  static u8 ends(int k) { using namespace squares; const Map& Q = MAP; const int a = Q.a0 + k % Q.na, c = Q.c0 + k / Q.na; const bool wide = Q.s[k].is & 16; u8 m = 0; for (int e = 0; e < 4; e++) { const Slot* by = slot(a + (e == 1) - (e == 0), c + (e == 3) - (e == 2)); if (!by || !by->is || (wide && !by->shown)) m |= 1 << e; } return m; }
  // the bank, of what the page has answered. (Where the two are too far apart there is none: 60 m in a city; elsewhere the coarse grid is that far off a cliff's own height)
  void bank() {
    if (!rims.n || rimOf >= n) return; One& o = at[rimOf]; const int m = rims.n; const bool wide = MAP.s[rimOf].is & 16; const float most = wide ? 1000 : 60; for (int i = 0; i < m; i++) { Rim& r = rims.p[i]; if (!(r.old > r.h - most && r.old < r.h + most)) r.old = r.h; if (!wide || !(r.out > r.old - 60 && r.out < r.old + 60)) r.out = r.old; } hfree(o.bank); o.bank = (Rim*)halloc(m * sizeof(Rim)); memcpy(o.bank, rims.p, m * sizeof(Rim)); o.nb = m; o.got = o.rimmed; rims.n = 0;
  }
  void unbank(Banks& b) { for (const u32 d : b.d) drop(DRAW, d); drop(MESH, b.mesh); b = {}; }
  // the banks of a joint's squares (b.now), as one mesh, those with the near picture first. Seen from both sides. Land that is no city's has flat meadows across such a border: from its top the bank
  // goes on under the terrain, OUT wide, so that a pixel right on the border which neither covers (the terrain is cut out pixel by pixel) shows the ground's colour and not the sky's
  void banks(int j) {
    using namespace squares; Banks& b = js[j].b; const u64 want = b.now; unbank(b); b.in = b.now = want; if (!want) return; banked++; const i32 a = (ja + j % jn) * SIDE, c = (jc + j / jn) * SIDE; int most = 0; const auto one = [&](int e) { const Slot* s = want >> e * 4 & 15 ? square(j, e) : 0; return s ? at + (s - MAP.s) : (One*)0; }; for (int e = 0; e < ALL; e++) if (const One* o = one(e)) most += o->nb * 3;
    struct P3 { float x, y, z; }; P3* v = anew<P3>(most); i8* nn = azero<i8>(most * 4); u32* I = anew<u32>(most * 8); int m = 0, ni = 0, cut[GROUPS + 1] = {}; float w[6]; ::land::nil(w);
    for (int g = 0; g < GROUPS; g++) { cut[g] = ni; for (int e = 0; e < ALL; e++) { const One* o = one(e); if (!o || groupOf(a + e % SIDE, c + e / SIDE) != g) continue; const int R = square(j, e)->is & 16 ? 3 : 2; const int sides = (int)(want >> e * 4 & 15); for (int i = 0; i < o->nb; i++) {
      const Rim& r = o->bank[i]; if (!(sides >> r.side & 1)) continue; /* (it faces as the ground on it does along the border: across a cliff a strip of rock, not of meadow stood on its side) */ const Rim &p0 = i && o->bank[i - 1].side == r.side ? o->bank[i - 1] : r, &p1 = i + 1 < o->nb && o->bank[i + 1].side == r.side ? o->bank[i + 1] : r; const float dt = (r.side < 2 ? p1.z - p0.z : p1.x - p0.x) * .01f, dh = dt > .1f ? (p1.h - p0.h) / dt : 0, nl = 127 / __builtin_sqrtf(1 + dh * dh), up = nl, along = -dh * nl; for (int q = 0; q < R; q++) { const int go = q == 2 ? (int)(OUT * 100) : 0; P3& p_ = v[m + q]; p_ = {(float)(e % SIDE * SIDE_CM + r.x + (r.side == 0 ? -go : r.side == 1 ? go : 0)), (float)(q == 2 ? r.out - .03f : q ? hi(r.old, r.h) : lo(r.old, r.h) - 3) * 100, (float)(e / SIDE * SIDE_CM + r.z + (r.side == 2 ? -go : r.side == 3 ? go : 0))}; const float P[3] = {p_.x, p_.y, p_.z}; for (int k = 0; k < 3; k++) { w[k] = P[k] < w[k] ? P[k] : w[k]; w[k + 3] = P[k] > w[k + 3] ? P[k] : w[k + 3]; } nn[(m + q) * 4 + 1] = (i8)up; nn[(m + q) * 4 + (r.side < 2 ? 2 : 0)] = (i8)along; nn[(m + q) * 4 + 3] = GROUND; }
      if (i + 1 < o->nb && o->bank[i + 1].side == r.side) for (int q = 0; q + 1 < R; q++) { const u32 p = (u32)(m + q), n = p + (u32)R, T[12] = {p, p + 1, n, p + 1, n + 1, n, p, n, p + 1, p + 1, n, n + 1}; for (const u32 t : T) I[ni++] = t; }
      m += R; } } }
    if (!ni) return; const bool wide = m > 65535; const void* ix = I; if (!wide) { u16* o = anew<u16>((u32)ni); for (int k = 0; k < ni; k++) o[k] = (u16)I[k]; ix = o; } static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const Buf B[2] = {{v, (u32)m * 12}, {nn, (u32)m * 4}}; Box x = boxOf(w); for (float& h : x.h) h += 1;
    const float M[16] = {.01f, 0, 0, 0, 0, .01f, 0, 0, 0, 0, .01f, 0, (float)(a * SIDE_M), 0, (float)(c * SIDE_M), 1}; How h; h.at = M; b.mesh = mesh(m, A, 2, B, 2, ix, ni, x, wide ? 4 : 2); cut[GROUPS] = ni; for (int g = 0; g < GROUPS; g++) if (cut[g + 1] > cut[g]) { h.from = (u32)cut[g]; h.count = (u32)(cut[g + 1] - cut[g]); b.d[g] = draw(b.mesh, mis[OPEN + g] ? mis[OPEN + g] : mis[g], h); }
  }

  // ---- the joints
  static int cell(i32 v) { return v >= 0 ? v / SIDE : -((SIDE - 1 - v) / SIDE); }
  void part(Joint& J) { for (const u32 d : J.d) drop(DRAW, d); drop(MESH, J.mesh); const Banks b = J.b; J = {}; J.b = b; }
  // the squares of a joint in the order they lie in its mesh: neighbours follow each other (as an N, and four of those again)
  static int nth(int k) { return (k & 1) | (k >> 1 & 1) * SIDE | (k >> 2 & 1) * 2 | (k >> 3 & 1) * 2 * SIDE; }
  squares::Slot* square(int j, int e) const { return squares::slot((ja + j % jn) * SIDE + e % SIDE, (jc + j / jn) * SIDE + e / SIDE); }
  // a joint laid from the far blocks that are in: those with the near picture, then those with the far one; the points in cm from its corner, exactly the squares' own.
  // (No fourth number: only a near file has it, squares.h Ways, and a far square of a mesh of its own does without too)
  void lay(int j) {
    using namespace squares; Joint& J = js[j]; part(J); laid++; const squares::Head* H[ALL]; int of_[ALL], m = 0; u32 nv = 0, ni = 0; i32 base = 1 << 30, top = -(1 << 30);
    for (int g = 0; g < GROUPS; g++) for (int k = 0; k < ALL; k++) { const int e = nth(k); const Slot* s = square(j, e); const squares::Head* h = s ? s->f : 0; if (!h || groupOf(h->a, h->c) != g) continue; H[m] = h; J.sort[e] = (u8)g; of_[m++] = e; nv += (u32)h->nv; ni += (u32)h->part[P_SEA] * 3; if (h->lo < base) base = h->lo; if (h->hi > top) top = h->hi; }
    if (!m) return; struct P3 { float x, y, z; }; P3* P = anew<P3>(nv + 1); u32 *N = anew<u32>(nv + 1), *I = anew<u32>(ni + 1); u32 v = 0, cut[SORTS + 1] = {}, go[SORTS]; const auto openOf = [&](const squares::Head& h, int g) { return mis[OPEN + g] ? (u32)h.part[P_HARD] * 3 : 0; };
    for (int k = 0; k < m; k++) { const int g = J.sort[of_[k]]; const u32 so = openOf(*H[k], g); cut[g + 1] += (u32)H[k]->part[P_SEA] * 3 - so; cut[GROUPS + g + 1] += so; } for (int g = 0; g < SORTS; g++) { cut[g + 1] += cut[g]; go[g] = cut[g]; } const u32 q = cut[SORTS]; // (where each sort begins in the mesh, and how far it is filled)
    for (int k = 0; k < m; k++) {
      const squares::Head& h = *H[k]; const u8* b = (const u8*)&h; const V* p = (const V*)(b + h.pos); const u32 *no = (const u32*)(b + h.nrm), c = (u32)h.part[P_SEA] * 3; const int e = of_[k]; const float x = (float)(e % SIDE * SIDE_CM), y = (float)(h.y0 - base), up = (float)h.up, z = (float)(e / SIDE * SIDE_CM);
      const int g = J.sort[e]; const u32 so = openOf(h, g); u32 &hard = go[g], &open = go[GROUPS + g]; J.uid[e] = h.uid; J.from[0][e] = hard; J.count[0][e] = c - so; J.from[1][e] = open; J.count[1][e] = so; u32 o = v; const auto next = [&](u32 t) -> u32& { return I[t < so ? open++ : hard++]; }; const auto corner = [&](u32 t) { return h.wide ? ((const u32*)(b + h.ix))[t] : (u32)((const u16*)(b + h.ix))[t]; }; const auto put = [&](u32 i) { P[v] = {x + p[i].x, y + p[i].y * up, z + p[i].z}; N[v++] = no[i]; };
      if (h.part[P_SEA + 1] == h.part[P_SEA]) { for (u32 i = 0; i < (u32)h.nv; i++) put(i); for (u32 t = 0; t < c; t++) next(t) = o + corner(t); }
      else { u32* to = anew<u32>(h.nv); memset(to, 0xff, (u32)h.nv * 4); for (u32 t = 0; t < c; t++) { const u32 i = corner(t); if (to[i] == ~0u) { to[i] = v; put(i); } next(t) = to[i]; } } // (without the points only its water has)
    }
    if (!q) return; const bool wide = v > 65535; if (!wide) { u16* w = (u16*)I; for (u32 t = 0; t < q; t++) w[t] = (u16)I[t]; }
    static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const Buf B[2] = {{P, v * 12}, {N, v * 4}}; const i32 a = (ja + j % jn) * SIDE, c = (jc + j / jn) * SIDE; const float half = SIDE * SIDE_CM / 2.f, up = (top - base) / 2.f; const Box box = {{half, up, half}, {half, up + 1, half}};
    const float M[16] = {.01f, 0, 0, 0, 0, .01f, 0, 0, 0, 0, .01f, 0, (float)(a * SIDE_M), base / 100.f, (float)(c * SIDE_M), 1}; J.mesh = mesh((int)v, A, 2, B, 2, I, (int)q, box, wide ? 4 : 2); How w; w.at = M;
    for (int g = 0; g < SORTS; g++) { w.from = cut[g]; w.count = cut[g + 1] - cut[g]; if (w.count) J.d[g] = draw(J.mesh, mis[g < GROUPS ? g : OPEN + g - GROUPS], w); }
  }
  // the joint to be laid this frame, by what the last one found
  void join() {
    int best = -1; for (int j = 0; j < jn * jm; j++) {
      Joint& J = js[j]; if (!J.live && J.mesh) part(J); if (!J.miss) { J.had = J.still = J.owed = 0; continue; } J.owed += J.miss; if (J.miss != J.had) { J.had = J.miss; J.still = 0; } else J.still++;
      if (J.owed >= WORTH && (J.still >= REST || J.owed >= WORTH * 4) && J.miss + __builtin_popcount(J.in) > 1 && (best < 0 || J.miss > js[best].miss)) best = j; } // (one square alone gains nothing)
    if (best >= 0) lay(best);
  }
  // which squares of a joint are drawn from it. The core draws neighbours as one where they follow each other in the mesh, over a few that are out of view too: not over one that isn't drawn from here
  void pieces(int j, bool on) {
    using namespace squares; Joint& J = js[j]; const bool other = J.in != J.now; J.in = J.now;
    for (int g = 0; g < SORTS; g++) {
      if (!J.d[g]) continue; const int o = g >= GROUPS; int all = 0, m = 0; int L[ALL]; for (int k = 0; k < ALL; k++) { const int e = nth(k); if (!J.count[o][e] || J.sort[e] != g % GROUPS) continue; all++; if (J.in >> e & 1) L[m++] = e; }
      if (other && m) { Stretch* p = parts(J.d[g], m, 0, P_CULL, m == all ? GAP : 0); for (int k = 0; k < m; k++) { const squares::Head& h = *square(j, L[k])->f; const Stretch S = {J.from[o][L[k]], J.count[o][L[k]], {(float)(h.a * SIDE_M), (h.lo - 1) / 100.f, (float)(h.c * SIDE_M), (float)((h.a + 1) * SIDE_M), (h.hi + 1) / 100.f, (float)((h.c + 1) * SIDE_M)}}; memcpy(p + k, &S, sizeof S); } }
      show(J.d[g], on && m); drawn += m > 0;
    }
  }
  void unlap(bool lost) { if (!lost) for (int k = 0; k < nl; k++) { for (const u32 d : laps[k].d) drop(DRAW, d); drop(MESH, laps[k].mesh); } hfree(laps); laps = 0; nl = 0; lapped = 0; }
  // what grows takes the ground's own light with it: what the day makes of its photograph (squares_low.mat realGround), and the photograph itself (trees.h grass, veg_low.mat). The colours grass is given have the photograph's gain in them already (field.cpp pixel); what it reads from the picture itself hasn't
  void tellGrass() const { const Feed& f = now; Mirrored& m = theMirrored(); const bool c = f.light[1] && f.close[0]; m.photo[0] = c ? f.close[0] : 0; m.photo[1] = f.close[1]; for (int e = 0; e < 4; e++) m.photoR[e] = c ? f.closeR[e] : 0; m.photoK = f.closeK; m.gain = f.sat[0]; for (int e = 0; e < 3; e++) { m.day[e] = f.wb[e] * (f.light[1] ? 1.12f : 1); m.sun[e] = f.sun[e]; } m.sun[3] = f.light[1] ? f.sat[1] : 0; }
  void tubesOn() {
    tubeNow = false; if (!tubePic[0] || !mat[mat::tube_low] || now.light[1]) return; const bool fresh = !tubeMi; if (fresh) { tubeMi = mi(mat::tube_low); offset(tubeMi, -1, -4); }
    if (fresh || tubePic[0] != tubeHad[0] || tubePic[1] != tubeHad[1]) { tex(tubeMi, par::tube_low::tunnel, tubePic[0], tubePic[1]); tubeHad[0] = tubePic[0]; tubeHad[1] = tubePic[1]; }
  }
  void tube(One& o, const squares::Head& h, const void* parts) {
    o.tubed = 1; if (!tubes::count(h)) return; tubeNow = true; const tubes::Made T = tubes::make(h, (const placed::Head*)parts); if (!T.ni) return;
    static const Attr A[3] = {{POSITION, 0, U16 | 3, 0, 0, 28}, {CUSTOM0, 0, F32 | 3, 0, 8, 28}, {CUSTOM0 + 1, 0, I8 | 3, 0, 24, 28}}; const Buf B = {T.v, (u32)T.nv * 28}; const void* ix = T.ix; const bool wide = T.nv > 65535; if (!wide) { u16* w = anew<u16>((u32)T.ni); for (int k = 0; k < T.ni; k++) w[k] = (u16)T.ix[k]; ix = w; }
    int lo_ = 65535, hi_ = 0; for (int k = 0; k < T.nv; k++) { lo_ = T.v[k].y < lo_ ? T.v[k].y : lo_; hi_ = T.v[k].y > hi_ ? T.v[k].y : hi_; } const float up = .01f * h.up, half = squares::SIDE_CM / 2.f; const Box box = {{half, (lo_ + hi_) / 2.f, half}, {half, (hi_ - lo_) / 2.f + 1, half}};
    const float M[16] = {.01f, 0, 0, 0, 0, up, 0, 0, 0, 0, .01f, 0, (float)(h.a * squares::SIDE_M), h.y0 / 100.f, (float)(h.c * squares::SIDE_M), 1}; o.tube = mesh(T.nv, A, 3, &B, 1, ix, T.ni, box, wide ? 4 : 2); How w; w.at = M; w.order = order - 1; /* (before the squares, so that depth leaves out their own plain walls behind it: 4 ms of the tablet's 17.5 inside a tunnel) */ o.dt = draw(o.tube, tubeMi, w);
  }
  void lapse(bool on) {
    tellGrass();
    namespace P = par::track_low; const ::Track* t = track && track->on && trackPic[0][0] && trackPic[1][0] && trackPic[2][0] ? track : 0; if (t != lapped) { unlap(false); if (t) { laps = (Lap*)halloc((u32)t->n * sizeof(Lap) + 8); memset((void*)laps, 0, (u32)t->n * sizeof(Lap)); nl = t->n; } lapped = t; } if (!t) return;
    const bool fresh = !wear[0]; if (fresh) { for (int k = 0; k < 2; k++) { wear[k] = mi(mat::track_low); offset(wear[k], k ? -2 : -1.5f, k ? -10 : -6); } /* (over the squares' own strips: -1, -4) */ dot = texture(1, 1, RG8); texels(dot, 1, 1, azero<u8>(4), 2); }
    const bool pics = fresh || differ((const float*)trackPic, (const float*)hadPic, 6), light = fresh || wore[0] != now.light[0] || wore[1] != now.wet; static const float NIL[4] = {};
    for (const u32 m : wear) { if (pics) { tex(m, P::trackD, trackPic[0][0], trackPic[0][1]); tex(m, P::trackN, trackPic[1][0], trackPic[1][1]); tex(m, P::trackM, trackPic[2][0], trackPic[2][1]); } if (light) { put(m, P::lamp, now.light[0]); put(m, P::wet, now.wet); } if (gs && gs->tex) { tex(m, P::shadeTex, gs->tex, LINEAR | REPEAT); put4(m, P::shadeK, gs->K); } else if (fresh) { tex(m, P::shadeTex, dot, NEAREST); put4(m, P::shadeK, NIL); } }
    memcpy(hadPic, trackPic, sizeof hadPic); wore[0] = now.light[0]; wore[1] = now.wet; const float far = now.fade[2] + 1 / now.fade[3]; bool made = false;
    for (int k = 0; k < nl; k++) { Lap& l = laps[k]; if (!l.mesh && !made) { made = true; lap(l, t->part(k), t->b + t->at[k] + sizeof(::Track::Part), far); } for (const u32 d : l.d) if (d) { show(d, on); drawn += on; } } /* (a part a frame) */
  }
  void lap(Lap& l, const ::Track::Part& p, const u8* b, float far) {
    static const Attr A[4] = {{POSITION, 0, U16 | 3, 0, 0, 8}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}, {CUSTOM0 + 1, 2, I16 | 3, 0, 0, 8}, {CUSTOM0 + 2, 3, U8 | 3, NORM, 0, 4}}; const u32 nv = (u32)p.nv; const Buf B[4] = {{b, nv * 8}, {b + nv * 8, nv * 4}, {b + nv * 12, nv * 8}, {b + nv * 20, nv * 4}};
    const float S = (float)squares::SIDE_M, x = p.a * S, z = p.c * S, up = (float)(p.hi - p.lo) / 2, M[16] = {.01f, 0, 0, 0, 0, .01f, 0, 0, 0, 0, .01f, 0, x - 10, p.lo / 100.f, z - 10, 1}; const Box box = {{S * 50 + 1000, up, S * 50 + 1000}, {S * 50 + 1000, up + 1, S * 50 + 1000}}; const float wb[6] = {x - 10, p.lo / 100.f - 1, z - 10, x + S + 10, p.hi / 100.f + 1, z + S + 10};
    l.mesh = mesh((int)nv, A, 4, B, 4, b + nv * 24, p.n0 + p.n1, box, 2); How w; w.at = M; for (int k = 0; k < 2; k++) { w.from = k ? (u32)p.n0 : 0; w.count = (u32)(k ? p.n1 : p.n0); if (w.count) { l.d[k] = draw(l.mesh, wear[k], w); within(l.d[k], wb, far); } }
  }
  // what it keeps of its own, let go of
  // (the close photograph goes too: what grows is drawn before the next place's ground has told it of its own, tellGrass, #1067)
  void room() { theMirrored().photo[0] = 0; hfree(laps); laps = 0; nl = 0; lapped = 0; hfree(gs); gs = 0; for (int k = 0; k < n; k++) hfree(at[k].bank); hfree(at); hfree(js); at = 0; js = 0; n = jn = jm = 0; }
  void frame(bool on) {
    const squares::Map& Q = MAP; const int m = Q.na * Q.nc; const bool lost = !live(); begin(); if (lost) { for (int k = 0; k < n; k++) hfree(at[k].bank); memset((void*)at, 0, n * sizeof(One)); memset((void*)js, 0, jn * jm * sizeof(Joint)); kinds = landKinds = rock = seen = 0; unlap(true); wear[0] = wear[1] = 0; tubeMi = 0; }
    if (of != Q.s || n != m) { if (!lost) { for (int k = 0; k < n; k++) clear(at[k]); for (int j = 0; j < jn * jm; j++) { part(js[j]); unbank(js[j].b); } unlap(false); } room(); seen = 0; at = (One*)halloc(m * sizeof(One) + 16); memset((void*)at, 0, m * sizeof(One)); of = Q.s; n = m;
      ja = cell(Q.a0); jc = cell(Q.c0); jn = m ? cell(Q.a0 + Q.na - 1) - ja + 1 : 0; jm = m ? cell(Q.c0 + Q.nc - 1) - jc + 1 : 0; js = (Joint*)halloc(jn * jm * sizeof(Joint) + 16); memset((void*)js, 0, jn * jm * sizeof(Joint)); }
    if (now.hi[0] && now.far[0] && now.land[0] && now.grain[0] && (now.light[1] || now.grit[0]) && (!(now.light[1] || MAP.has & 16) || (now.gravel[0] && now.slabs[0] && now.turf[0] && now.shade[0]))) {
      if (!kinds) start(); if (first || differ((const float*)&now, (const float*)&was, sizeof now / 4)) { if (now.light[1] || mixed) rocks(); for (int k = 0; k < NMI; k++) if (mis[k]) look(mis[k], k == STRIP || k == LAND_STRIP, k < STRIP || k >= OPEN ? k & 1 : false, now.light[1] || ofLand(k)); was = now; first = 0; }
      shades(lost); join(); tubesOn(); for (int j = 0; j < jn * jm; j++) { Joint& J = js[j]; J.now = J.b.now = 0; J.miss = 0; J.live = 0; }
      const bool turned = seen != Q.ver + 1; seen = Q.ver + 1; drawn = tris = 0; for (int k = 0; k < n; k++) {
        const squares::Slot& s = Q.s[k]; One& o = at[k]; if (!s.f && !s.n && !o.uid && !o.rimmed) continue; if (turned) o.need = ends(k); const i32 a = Q.a0 + k % Q.na, c = Q.c0 + k / Q.na, A = cell(a), C = cell(c); Joint& J = js[(C - jc) * jn + A - ja]; const int e = (c - C * SIDE) * SIDE + a - A * SIDE; const bool has = s.f && J.uid[e] == s.f->uid; J.live |= has;
        const squares::Drawn D = s.shown == 1 && s.n && o.uid == s.n->uid ? squares::Drawn{s.n, true} : squares::drawn(s); const squares::Head* h = D.h; o.on = 0; if (!h) { if (o.uid || o.rimmed) clear(o); continue; }
        const bool in = has && D.far; if (in) { J.now |= 1u << e; if (o.uid && !(s.n && o.uid == s.n->uid)) clear(o, false); } else { if (o.uid != h->uid) { clear(o, false); make(o, *h); } J.miss += D.far && s.f; } // (its near mesh is kept as long as that is in)
        const int most = in ? s.f->part[squares::P_SEA] : 0; if (!(in ? most > 0 : o.d || o.df || o.open || o.dfo)) continue; o.on = 1; if (rims.n && k == rimOf) bank(); if (o.nb) J.b.now |= (u64)(o.need & o.got) << e * 4;
        const bool far = D.far && !h->far; auto put = [&](u32 d, bool now_) { if (d) { show(d, on && now_); drawn += now_; } }; put(o.open, !in && !far); put(o.dfo, !in && far); put(o.d, !in && !far); put(o.cast, !in && !far); put(o.ds, !in && !far); if (tubeMi && !in && !far && !o.tubed && !tubeNow && !h->far && (s.p || !(s.is & 4) || s.lost & 8)) tube(o, *h, s.p); put(o.dt, !in && !far); put(o.df, !in && far); tris += in ? most : squares::trisOf(*h, D.far).part[squares::P_SEA] + (far ? 0 : (int)h->sni / 3);
      }
      for (int j = 0; j < jn * jm; j++) { Joint& J = js[j]; if (J.mesh) pieces(j, on); if (J.b.in != J.b.now) banks(j); for (const u32 d : J.b.d) if (d) { show(d, on); drawn++; } }
      lapse(on);
    }
    { const float L[2] = {now.light[0], now.light[0] * UNDER_LAMPS}; if (lost || differ(L, LAMPS_SENT, 2)) { memcpy(LAMPS_SENT, L, 8); global(0, 31, L[0], L[1], 0, 0); } }
    end();
  }
};
EX(shNew) Sheets* shNew() { Sheets* S = (Sheets*)halloc(sizeof(Sheets)); memset((void*)S, 0, sizeof(Sheets)); return S; }
EX(shFeed) Sheets::Feed* shFeed(Sheets* S) { return &S->now; }
// a bank to be made: how many points (at shRimAt, { x, z cm, height, the old ground's to be filled in, side } each), of the square shRimOf in the index's table
EX(shRim) int shRim(Sheets* S) { return S->rim(); }
EX(shRimOf) int shRimOf(Sheets* S) { return S->rimOf; }
EX(shRimAt) Sheets::Rim* shRimAt(Sheets* S) { return S->rims.p; }
EX(shFrame) void shFrame(Sheets* S, int on) { S->frame(on); }
// what is drawn, for tools: draws, triangles
EX(shDrawn) int shDrawn(Sheets* S, int tris) { return tris ? S->tris : S->drawn; }
// (tests and tools: how many joints were laid so far (-1: how many times banks were), how many there are, how many squares are drawn from them, how many far ones aren't; how many banks are drawn, how many squares have a mesh of their own, how many of those strips)
EX(shJoints) int shJoints(Sheets* S, int what) { int k = 0; if (what <= 0) return what ? S->banked : S->laid; for (int j = 0; j < S->jn * S->jm; j++) { const Sheets::Joint& J = S->js[j]; k += what == 1 ? J.mesh != 0 : what == 2 ? __builtin_popcount(J.in) : what == 3 ? J.miss : 0; } if (what > 3) for (int i = 0; i < S->n; i++) { const Sheets::One& o = S->at[i]; k += o.on && (what == 4 ? o.nb != 0 : what == 5 ? o.uid != 0 : o.ds != 0); } return k; }
EX(shFree) void shFree(Sheets* S) { S->room(); hfree(S->rims.p); S->free(); hfree(S); }
}

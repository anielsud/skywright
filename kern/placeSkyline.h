// A real city made with its World (place.h buildTowns, cityStands), out of what is stored of it: its drawing (cityDraw.h), its solids (solids.h), its signs (signs.h) with where their faces are in their picture and
// the place's survey of its streets' names, the far city past it (horizon.h) from its file's header, and the stream that brings its buildings in (cityStream.h). Then the tall buildings near anywhere the flight may
// start, at once; the rest once it has started. The first four are the session's, whose renderer outlasts a World; the stream goes with the World. Between the two steps the page puts in what answers a job (csLanes)
#pragma once
#include "placeTowns.h"
#include "placeCity.h"
namespace game {
// what the tools set before a World is made, after placeTowns.h's: BARE a bake's World, which is to have no city (it stands on the files being made); PLAIN no signs; UNCUT nothing left out of what is drawn by its
// blocks; NEARLY walls not made whole quads far off; NO_FAR without the far city
enum { SKY_BARE = 4, SKY_PLAIN = 8, SKY_UNCUT = 16, SKY_NEARLY = 32, SKY_NO_FAR = 64 };
struct Skyline {
  City* c; Solids* so; Signs* sg; citystream::Stream* S; i32 id, waits, tier; bool taken, far; // (id: what its jobs' answers go by; far: the buildings past its reach too, farCity; waits: the tall groups left for later; taken: somebody has it, and lets it go)
};

// ---- the signs' picture (assets/pictures/signs.webp, 2048 x 3072: tools/bake/pictures/signs.js paints it by src/signs.js, the same numbers): each face's rectangle, in from its edges by some of a pixel
struct SignFaces {
  static constexpr double W = 2048, H = 3072; static const int GLYPHS = 72, FACES = Signs::F_GLYPH + GLYPHS;
  static constexpr const char* LETTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-&/',()#"; // (as many as there are widths of them)
  static constexpr double ADV[GLYPHS] = {16, 33.51, 34.384, 36.086, 36.086, 31.808, 29.278, 36.914, 36.086, 15.57, 27.576, 35.212, 29.278, 38, 36.086, 37.788, 32.682, 37.788, 35.212, 31.854, 30.106, 36.086, 30.98, 38, 32.682, 32.682, 31.808, 28.404, 30.106, 28.404, 30.106, 28.404, 17.318, 30.106, 29.278, 13.868, 14.788, 28.404, 13.868, 38, 29.278, 30.106, 30.106, 30.106, 19.894, 26.702, 18.192, 29.278, 25.92, 38, 26.702, 25.874, 25.874, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 27.576, 14.788, 20.722, 33.51, 19.066, 14.788, 14.788, 15.616, 15.616, 27.576};
  static Signs::Rect in(double x, double y, double w, double h, double e) { return {(x + e) / W, 1 - (y + h - e) / H, (x + w - e) / W, 1 - (y + e) / H}; }
  // all of them, in signs.h's order (F_*); o: FACES
  static void all(Signs::Rect* o) {
    typedef Signs S; const auto run = [&](int n, int across, double x, double y, double w, double h) { for (int i = 0; i < n; i++) *o++ = in(x + (i % across) * w, y + (i / across) * h, w, h, 1.5); }; const auto mid = [&](double x) { *o++ = in(x + 16, 976, 0, 0, 0); }; // (a flat colour: its middle)
    run(S::N_SHOP, 8, 0, 0, 256, 64); run(S::N_NEON, 8, 0, 640, 256, 64); run(S::N_BLADE, 24, 0, 832, 64, 256); run(8, 4, 0, 1088, 512, 256); run(8, 4, 0, 2048, 512, 256); run(S::N_BU, 4, 0, 2560, 512, 144); run(S::N_PO, 12, 0, 2848, 168, 224); run(S::N_TS, 8, 0, 1600, 256, 320);
    for (int k = 0; k < 5; k++) mid(1536 + 32 * k); *o++ = in(1536, 832, 128, 128, 1); *o++ = in(1664, 832, 256, 64, 1); *o++ = in(1664, 896, 256, 64, 1);
    for (int i = 0; i < GLYPHS; i++) { const double x = (i % 51) * 40, y = 1920 + (i / 51) * 64; *o++ = {(x + 1) / W, 1 - (y + 63) / H, (x + 1 + ADV[i]) / W, 1 - (y + 1) / H}; }
  }
  static int letter(u8 c) { for (int k = 0; LETTERS[k]; k++) if ((u8)LETTERS[k] == c) return k; return 0; } // (one it has not: a space)
};
// by tier (Low has none): storefront faces; the share of low buildings by a street with a billboard; Times Square's screens, how high up its walls and whether on every wall; how near the camera street signs and gantries are
static constexpr Signs::Tier SIGN_TIER[4] = {{}, {0.04, 0.03, 0.02, 22, 0, 260, 1100}, {0.07, 0.05, 0.035, 55, 1, 360, 1600}, {0.1, 0.07, 0.05, 70, 1, 460, 2000}};
static Signs* signsNew(const nature::PlaceData& P, int tier) {
  AtHome h; static constexpr double SQUARE[2] = {40.7580, -73.9855}; /* (Times Square: the bowtie between 42nd and 47th Streets, Broadway and 7th Avenue) */ double d[9]; memcpy(d, &SIGN_TIER[tier], 56); nature::localOf(P, SQUARE, d + 7);
  double* f = (double*)halloc((SignFaces::FACES * 4 + SignFaces::GLYPHS) * 8); SignFaces::all((Signs::Rect*)f); memcpy(f + SignFaces::FACES * 4, SignFaces::ADV, sizeof SignFaces::ADV); return snNew(d, f, f + SignFaces::FACES * 4);
}
// the place's survey of its streets' signs (signs.json.gz, tools/realworld/signs.py: names, posts of 10 numbers, stops of 5, gantries of 7), b: n bytes. false: not one
static bool signsSurvey(Signs* S, u8* b, u32 n) {
  AtHome h; Packed f; if (!f.open(b, n, false) || !f.all()) { f.free(); return false; } Row<i32> L[5] = {}; enum { POSTS, STOPS, GANTRIES, AT, TEXT }; int got = 0; ::Json J(f.out, f.size); const auto nums = [&](Row<i32>& o) { J.arr([&] { o.push((i32)J.num()); }); got++; };
  J.obj([&](::Json::Str k) { if (k.is("posts")) nums(L[POSTS]); else if (k.is("stops")) nums(L[STOPS]); else if (k.is("gantries")) nums(L[GANTRIES]);
    else if (k.is("names")) { got++; L[AT].push(0); J.arr([&] { if (!J.null()) { const ::Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) { const u8 c = s.p[i]; if ((c & 0xc0) == 0x80) continue; /* (a letter past ASCII is one, whose first byte it hasn't) */ if (c != '\\') { L[TEXT].push(SignFaces::letter(c)); continue; } const u8 e = i + 1 < s.n ? s.p[++i] : 0; if (e == 'u') i += 4; L[TEXT].push(e == 'u' ? 0 : SignFaces::letter(e)); } } L[AT].push(L[TEXT].n); }); } else J.skip(); });
  const bool ok = J.done() && got == 4 && L[POSTS].n % 10 == 0 && L[STOPS].n % 5 == 0 && L[GANTRIES].n % 7 == 0; f.free();
  if (ok) { u32 m = 0; for (const auto& l : L) m += (u32)l.n; i32 *o = (i32*)halloc(m * 4 + 8), *at[5], *p = o; for (int k = 0; k < 5; k++) { at[k] = p; if (L[k].n) memcpy(p, L[k].p, (u32)L[k].n * 4); p += L[k].n; } const i32 c[3] = {L[POSTS].n / 10, L[STOPS].n / 5, L[GANTRIES].n / 7}; hfree(S->own); snSurvey(S, c, at[POSTS], at[STOPS], at[GANTRIES], at[AT], at[TEXT], o); }
  for (auto& l : L) hfree(l.p); return ok;
}

// ---- the far city: its tiles, its groups of tiles in relief, those a block at a time, and the tall groups' numbers, each in the order its file first tells of it
struct FarNumbers {
  Row<i32> at; int n() const { return at.n / 2; } int of(i32 x, i32 z) const { for (int k = 0; k < at.n; k += 2) if (at.p[k] == x && at.p[k + 1] == z) return k / 2; return -1; } int num(i32 x, i32 z) { int k = of(x, z); if (k < 0) { k = n(); at.push(x); at.push(z); } return k; }
};
static void farCity(citystream::Stream* S, const nature::FarFile& F, int tier) {
  static constexpr double RELIEF_D[4] = {1600, 1900, 3200, 3600}, MID_D[4] = {3000, 3300, 5000, 5500}; static constexpr double SB = 4; constexpr double Gn = nature::FarFile::G; // (m: relief past this from a group's square, else boxes; its coarser levels past MID; relief groups a block a side)
  AtHome h; const double *T = F.tiles.p, *R = F.reliefs.p; const int nT = F.tiles.n / 8, nR = F.reliefs.n / 6; const double gs = Gn * F.tile, x0 = S->x0, z0 = S->z0; FarNumbers rel = {}, tall = {}, block = {}; const auto dn = [](double v, double n) { return (i32)fl(v / n); };
  for (int k = 0; k < nR; k++) { const double* r = R + k * 6; rel.num((i32)r[1], (i32)r[2]); block.num(dn(r[1], SB), dn(r[2], SB)); } const int baked = rel.n(); for (int k = 0; k < nT; k++) { const double* t = T + k * 8; rel.num(dn(t[0], Gn), dn(t[1], Gn)); tall.num(dn(t[0], 2), dn(t[1], 2)); }
  Horizon* H = hzNew(S->c, nT, rel.n(), block.n(), tall.n(), F.tile, gs, RELIEF_D[tier], MID_D[tier]); for (int k = 0; k < block.n(); k++) hzBlock(H, k, x0 + block.at.p[k * 2] * SB * gs, z0 + block.at.p[k * 2 + 1] * SB * gs);
  for (int k = 0; k < rel.n(); k++) { const i32 x = rel.at.p[k * 2], z = rel.at.p[k * 2 + 1]; hzGroup(H, k, x0 + x * gs, z0 + z * gs, k < baked ? block.of(dn(x, SB), dn(z, SB)) : -1); } for (int k = 0; k < nR; k++) { const double* r = R + k * 6; hzLevel(H, rel.of((i32)r[1], (i32)r[2]), (int)r[0], (int)r[3], (int)r[4], (int)r[5]); }
  FarNumbers tiles = {}; for (int k = 0; k < nT; k++) { const double* t = T + k * 8; tiles.at.push((i32)t[0]); tiles.at.push((i32)t[1]); hzTile(H, k, (int)t[2], (int)t[3], (int)t[4], (int)t[5], (int)t[6], (int)t[7], tall.of(dn(t[0], 2), dn(t[1], 2)), rel.of(dn(t[0], Gn), dn(t[1], Gn)), x0 + (t[0] + 0.5) * F.tile, z0 + (t[1] + 0.5) * F.tile); }
  // (which of its tiles and groups are the city's: what they draw is left out here, cityDraw.h tellFar)
  Row<i32> a = {}, g = {}; for (int k = 0; k < S->nt; k++) a.push(tiles.of(S->t[k].i, S->t[k].j)); for (int k = 0; k < tall.n(); k++) { g.push(tall.at.p[k * 2]); g.push(tall.at.p[k * 2 + 1]); g.push(k); } citystream::csHorizon(S, a.p, g.p, tall.n()); i32* const own[6] = {a.p, g.p, rel.at.p, tall.at.p, block.at.p, tiles.at.p}; for (i32* p : own) hfree(p);
}

// ---- the city
static Row<Skyline*>& skylines() { static Row<Skyline*> L = {}; return L; } // (those there are, for a file that comes late)
// how: placeTowns.h's and SKY_*; fitted: on the new streets. 0: something it stands on isn't there (why: M.stop)
static Skyline* skylineNew(Making& M, int tier, int how, bool fitted) {
  using namespace citystream; nature::Stored& F = *M.data->more; int talls = 0; for (int k = 0; k < F.city.n; k++) talls += F.city.t[k].tall;
  if (M.aside()) { if (!fitted || !F.squares.every) { M.stop("assets/real/", M.data->id, "/squares/buildings.gz", " doesn't have every building (tools/bake/fits_keep.mjs), and nothing else says how they stand"); return 0; } } /* (none stands back from the old streets' lines) */
  else if ((!M.lay && !fitted) || !F.over.b || F.over.recs != talls) { M.stop("assets/real/", M.data->id, M.lay || fitted ? "/setbacks.bin.gz" : "/layout/index.json", " is missing or was not made for this game (tools/bake/all.mjs)"); return 0; }
  const auto& H = F.city; static i32 count = 0; count = count % (LATE_MOST - 1) + 1; Skyline* o; City* c = csCity(tier, H.tile, H.x0, H.z0, how & SKY_UNCUT ? 0 : 1); { AtHome h; o = (Skyline*)halloc(sizeof(Skyline)); memset(o, 0, sizeof *o); o->c = c; o->id = count; o->so = soNew(); if (tier && !(how & SKY_PLAIN)) o->sg = signsNew(*M.data, tier); skylines().push(o); }
  const auto& L = F.index.chunks; areset(); i32* ch = anew<i32>((u32)L.n * 3 + 1); for (int k = 0; k < L.n; k++) { ch[k * 3] = L.p[k].ix; ch[k * 3 + 1] = L.p[k].iz; ch[k * 3 + 2] = L.p[k].file; }
  o->S = csNew(o->id, tier, (how & TOWN_WHOLE ? 0 : 1) | (how & SKY_NEARLY ? 0 : 2), M.data, fitted, ch, L.n, F.index.size, c, o->so, o->sg, crew::theirs(), p_clock()); o->S->patched = Towns::marina(M.data, o->S->patch); o->tier = tier; o->far = F.far.on && !(how & SKY_NO_FAR); if (o->sg) lateOf((u32)o->id * LATE_KINDS + LATE_SIGNS, *M.data, "signs.json.gz"); return o;
}
// its tall groups near any place a flight may start (at: where it does, about; every rooftop helipad, for a helicopter's; the stunt parks, whose starts are chosen after the World is built and need their buildings) now, the
// rest once it has started (csLater). Without a start (Node): all now. false: a piece of its file is broken
static bool skylineOpen(Making& M, Skyline* o, const double* at, bool heli) {
  double q[32]; int n = 0; const auto put = [&](double x, double z) { if (n < 16) { q[n * 2] = x; q[n * 2 + 1] = z; n++; } }; if (at) { put(at[0], at[1]); if (heli) for (int k = 0; k < o->S->nPad; k++) put(o->S->pad[k * 2], o->S->pad[k * 2 + 1]); const auto& L = M.data->land.lev; for (int k = 0; k < L.nPads; k++) put(L.pads[k].x, L.pads[k].z); }
  o->waits = o->S->open(q, n, at != 0); if (o->waits < 0) return false; if (o->far) farCity(o->S, M.data->more->far, o->tier); /* (its groups are the city's by number: known once that is open) */ return true;
}
// let go of: what it has in the session's memory (its drawing's meshes are the renderer's to drop first: src/realCity.js CityK). whole: nobody took it, so all of it
static void skylineEnd(Skyline* o, bool whole) { AtHome h; for (int k = 0; k < skylines().n; k++) if (skylines().p[k] == o) { skylines().cut(k); break; } if (whole) { citystream::csEnd(o->S); if (o->sg) snFree(o->sg); soFree(o->so); ctFree(o->c); } hfree(o); }
static bool lateSigns(i32 id, int state, u8* b, u32 n) { AtHome h; for (int k = 0; k < skylines().n; k++) { Skyline* o = skylines().p[k]; if (o->id == id && o->sg && !state) return signsSurvey(o->sg, b, n); } hfree(b); return true; }

void Making::buildTowns() { overWater(); if (why[0]) return; if (of & OF_CITY) { if (data->more->city.on && !(TOWN_HOW & SKY_BARE)) sky_ = skylineNew(*this, tier, TOWN_HOW, squared && data->more->squares.on && data->more->squares.n); } else if (of & OF_COLUMNS) houses(); }
EX(skOwn) Skyline* skOwn() { return thePlace->making ? theMaking().sky_ : 0; } // (the World's own; 0: none)
// another of this World's (tests): skOpen'd by its maker too
EX(skNew) Skyline* skNew(int tier, int how, int fitted) { Making& M = theMaking(); M.why[0] = 0; return skylineNew(M, tier, how, fitted); }
EX(skOpen) int skOpen(Skyline* o, const double* at, int heli) { return skylineOpen(theMaking(), o, at, heli) ? o->waits : -1; }
// what it is made of: its drawing, solids, signs, stream; its number, how many tall groups wait
EX(skSay) const double* skSay(Skyline* o) { static double d[6]; o->taken = true; const double v[6] = {(double)(uptr)o->c, (double)(uptr)o->so, (double)(uptr)o->sg, (double)(uptr)o->S, (double)o->id, (double)o->waits}; memcpy(d, v, sizeof v); return d; }
EX(skEnd) void skEnd(Skyline* o) { if (thePlace->making && theMaking().sky_ == o) theMaking().sky_ = 0; skylineEnd(o, false); }
// the signs alone, of the place the World is at (tests), and their survey in: 0: it is not one
EX(snPlace) Signs* snPlace(int tier) { return signsNew(*theMaking().data, tier); }
EX(snFile) int snFile(Signs* S, u8* b, u32 n) { return signsSurvey(S, b, n); }
}

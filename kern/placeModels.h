// What stands at a place, as it is stored (assets/models/places.bin.gz: tools/models/bake.mjs makes it): the airport's buildings, the launch complex, the marinas, the helipads, the stunt and water parks, the
// street's furniture. Read here where its bytes lie: they are put into this module's memory once, for the session, still packed, and stay there; a piece of the file (kern/packed.h) is opened when something in
// it is wanted, KEEP of them at most at a time, and all are let go of (rest) once a place is built and once a layer is made of them.
//   the file: 'SKP2', u32 header length, the header (JSON), the arrays (kern/unpack.h). Header: arrays [[where from the header's end, numbers, kind, bytes]], geos [shape], airport, airfields {} (the real ones: tools/models/airfield.mjs), launch [], marinas {},
//   helipads, parks {}, landmarks {}, furniture { name: geo } (people.h THING), trains { car: { form: { pos, nor, uv, lit, place, idx } } } (tools/models/trains), raceway {} (its buildings, the same: tools/models/raceway). An array is named by its number, or as { "$": number }
//   a shape is one of two sorts: { pos, nor, uv, col, atl, idx } (a building's: sitesBuild.h Stored), { a: [[name, numbers a corner, array]], i: array } (stood.h Given)
//   one that is missing, broken or not such a file: open says why, and the page asks for it again straight from the network (src/placeModels.js: a release's file may be the one before's); a load that has
//   none stops with the file's name
#pragma once
#include "json.h"
#include "packed.h"
#include "unpack.h"
#include "airportPlan.h"
namespace game { namespace models {
static const char NAME[] = "assets/models/places.bin.gz";
struct Text { const u8* p; u32 n; }; // (a value of the header's, as it is written there)
enum Kind : i32 { F32, U16, U32_, F64, I8, U8_ };
struct Array { i32 at, n, kind, bytes; }; struct Piece { i32 k; u32 use; u8* p; };
struct Store { static constexpr int KEEP = 2; Packed z; u8* head; u32 nHead, base, use; Row<Array> arrays; Row<Text> geos; Text parks, airport, airfields, launch, marinas, helipads, furniture, landmarks, fans, trains, raceway; Piece got[KEEP]; const char* bad; };
static Store* STORE = 0; // (the session's)

// ---- the header
// the value under `key` of the object t ({0, 0}: none), f(key, value) of each there is; f(value) of each in a list
template <class F> static void each(Text t, F f) { ::Json J(t.p, t.n); J.obj([&](::Json::Str k) { J.ws(); const u8* a = J.p; J.skip(); f(k, Text{a, (u32)(J.p - a)}); }); }
template <class F> static int list(Text t, F f) { int n = 0; if (!t.n) return 0; ::Json J(t.p, t.n); J.arr([&] { J.ws(); const u8* a = J.p; J.skip(); f(n, Text{a, (u32)(J.p - a)}); n++; }); return n; }
static Text in(Text t, const char* key) { Text o = {}; if (t.n && *t.p == '{') each(t, [&](::Json::Str k, Text v) { if (k.is(key)) o = v; }); return o; }
static Text in(Text t, const char* a, const char* b) { return in(in(t, a), b); }
static double num(Text t, double none) { if (!t.n || *t.p == 'n') return none; ::Json J(t.p, t.n); if (*t.p == 't' || *t.p == 'f') return J.yes(); return J.num(); }
static double num(Text t, const char* key, double none = 0) { return num(in(t, key), none); }
// a list's numbers (lists within it one after another) onto o; how many
static int nums(Text t, Vec<double>& o) { const int was = o.n; list(t, [&](int, Text v) { if (*v.p == '[') nums(v, o); else o.push(num(v, 0.)); }); return o.n - was; }
// those of t under each of the names (a space between), a 0 for one there isn't
static void fields(Text t, const char* names, Vec<double>& o) { while (*names) { char k[16]; int n = 0; while (*names && *names != ' ' && n < 15) k[n++] = *names++; k[n] = 0; while (*names == ' ') names++; o.push(num(t, k)); } }
static V3 point(Text t) { double v[3] = {}; list(t, [&](int i, Text x) { if (i < 3) v[i] = num(x, 0.); }); return {v[0], v[1], v[2]}; } // (a list of three)
// a text of the header's, its escapes undone, onto o with a 0 after it
static void words(Text t, Vec<char>& o) { ::Json J(t.p, t.n); const ::Json::Str s = J.str(); u8* w = anew<u8>(s.n + 1); const int n = ::Json::text(s, w); for (int k = 0; k < n; k++) o.push((char)w[k]); o.push(0); }

// ---- the arrays
static void broken(const char* why) { if (!STORE->bad) STORE->bad = why; }
// bytes a up to a + n of the file, in the piece they are in; 0: it is broken
static const u8* bytes(u32 a, u32 n) {
  Store& S = *STORE; const Packed& z = S.z; int k = 0, h = z.n - 1; while (k < h) { const int m = (k + h + 1) >> 1; if (z.at[m] <= a) k = m; else h = m - 1; } if (a + n > z.at[k + 1]) { broken("an array lies across two of its pieces"); return 0; }
  Piece* o = &S.got[0]; for (Piece& p : S.got) { if (p.p && p.k == k) { p.use = ++S.use; return p.p + (a - z.at[k]); } if (!p.p || (o->p && p.use < o->use)) o = &p; }
  AtHome at; hfree(o->p); o->k = k; o->use = ++S.use; o->p = (u8*)halloc(z.at[k + 1] - z.at[k] + Packed::ROOM); if (!z.piece(k, o->p)) { hfree(o->p); o->p = 0; broken("a piece of it is broken"); return 0; } return o->p + (a - z.at[k]);
}
static int number(Text t) { if (!t.n) return -1; return (int)(*t.p == '{' ? num(in(t, "$"), -1) : num(t, -1)); }
template <class T> struct KindOf; template <> struct KindOf<float> { static constexpr int K = F32; }; template <> struct KindOf<u16> { static constexpr int K = U16; }; template <> struct KindOf<u32> { static constexpr int K = U32_; };
template <> struct KindOf<double> { static constexpr int K = F64; }; template <> struct KindOf<i8> { static constexpr int K = I8; }; template <> struct KindOf<u8> { static constexpr int K = U8_; };
// the array t names, unpacked into the arena; n: how many numbers it has. None, or broken: 0, no numbers
template <class T> static T* take(Text t, int& n) {
  n = 0; const int k = number(t); if (k < 0) return 0; if (k >= STORE->arrays.n || STORE->arrays.p[k].kind != KindOf<T>::K) { broken("an array of another kind than it should be"); return 0; }
  const Array& a = STORE->arrays.p[k]; T* o = anew<T>(a.n + 4); const u8* b = bytes(STORE->base + (u32)a.at, (u32)a.bytes); if (!b) return 0; if (!packed::unpack(b, a.bytes, a.n, a.kind, o)) { broken("an array of it is broken"); return 0; } n = a.n; return o;
}
static int wide(Text t) { const int k = number(t); return k >= 0 && k < STORE->arrays.n && STORE->arrays.p[k].kind == U32_ ? 4 : 2; } // (bytes a number of a shape's list of corners)
// collision triangles, twenty numbers each, whichever way they are kept
static double* triangles(Text t, int& n) {
  const int k = number(t); if (k >= 0 && k < STORE->arrays.n && STORE->arrays.p[k].kind == F32) { const float* f = take<float>(t, n); double* o = anew<double>(n + 1); for (int i = 0; i < n; i++) o[i] = f[i]; n /= 20; return o; } double* d = take<double>(t, n); n /= 20; return d;
}
// the pieces that are open let go of
static void rest() { if (STORE) for (Piece& p : STORE->got) { hfree(p.p); p.p = 0; } }

// ---- opening it
static void drop(Store* S) { if (!S) return; S->z.free(); hfree(S->head); hfree(S->arrays.p); hfree(S->geos.p); for (Piece& p : S->got) hfree(p.p); hfree(S); }
static const char* opened(Store& S, u8* f, u32 n) {
  if (!S.z.open(f, n, true, true)) return "not a packed file, or cut short"; const Packed& z = S.z; if (z.n < 3 || z.at[1] != 8 || !z.piece(0, z.out)) return "not in its pieces"; const u8* t = z.out; if (t[0] != 'S' || t[1] != 'K' || t[2] != 'P' || t[3] != '2') return "not a file of models (SKP2)";
  S.base = 8 + Packed::word(t + 4); if (z.at[2] != S.base) return "its header isn't its second piece"; S.nHead = S.base - 8; S.head = (u8*)halloc(S.nHead + Packed::ROOM); if (!z.piece(1, S.head)) return "its header is broken";
  { ::Json J(S.head, S.nHead); J.skip(); if (!J.done()) return "its header is broken"; } int most = 0; bool sound = true; const u32 room = z.at[z.n] - S.base;
  each({S.head, S.nHead}, [&](::Json::Str k, Text v) {
    if (k.is("arrays")) list(v, [&](int, Text a) { double d[4] = {-1, -1, -1, -1}; list(a, [&](int i, Text x) { if (i < 4) d[i] = num(x, -1); }); sound &= d[0] >= 0 && d[1] >= 0 && d[1] < (1 << 28) && d[2] >= 0 && d[2] < 6 && d[3] >= 0 && d[0] + d[3] <= room; S.arrays.push({(i32)d[0], (i32)d[1], (i32)d[2], (i32)d[3]}); });
    else if (k.is("geos")) list(v, [&](int, Text g) { S.geos.push(g); });
    else { Text* o = k.is("parks") ? &S.parks : k.is("airport") ? &S.airport : k.is("airfields") ? &S.airfields : k.is("launch") ? &S.launch : k.is("marinas") ? &S.marinas : k.is("helipads") ? &S.helipads : k.is("furniture") ? &S.furniture : k.is("landmarks") ? &S.landmarks : k.is("fans") ? &S.fans : k.is("trains") ? &S.trains : k.is("raceway") ? &S.raceway : 0; if (o) { *o = v; most++; } } });
  for (const plan::Real& R : plan::REAL) if (sound && !in(S.airfields, R.id).n) return "it is of a release with fewer airports"; /* (a device's copy, still the last release's: the page asks the network for the new one) */
  if (sound && !in(S.furniture, "waysign").n) return "it is of a release with less on the sidewalks";
  return !sound ? "its header is broken" : most < 10 || !S.arrays.n ? "it isn't all there" : 0;
}
static bool here() { return STORE != 0; }
} }
// the file, n bytes at f (fileRoom's: this one's from now on). 0: it is here, instead of the one there was; else why not
EX(pmOpen) const char* pmOpen(u8* f, u32 n) {
  using namespace game::models; AtHome h; Store* S = (Store*)halloc(sizeof(Store)); memset((void*)S, 0, sizeof *S); const char* why = opened(*S, f, n); if (why) { drop(S); return why; } drop(STORE); STORE = S; return 0;
}

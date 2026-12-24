// What things are painted with: a paint is a number, its record what it is. One asked for by name is described by the page (src/paints.js) before the step that
// reads it; one made from another here (tinted, lit by a cabin's windows, heated, scorched, its colour moved into its vertices) is that one's record, changed.
// Its number is a name, and says nothing: neither which came first nor what goes before what (paintsMixed, a test's, hands them out in any order).
#pragma once
#include "build/tags.h"
namespace build {
enum : i32 { P_CLEAR = 1, P_WRITES = 2, P_TESTS = 4, P_TINTED = 8, P_FLAT = 16, P_FOG = 32, P_ONEPASS = 64, P_OFFSET = 128, P_TONED = 256, P_PALETTE = 512, P_FITTING = 1024 };
enum : i32 { BASIC, STANDARD, PHYSICAL }; enum : i32 { FRONT, BACK, BOTH }; enum : i32 { PLAINLOOK, SHAREDLOOK, RELIEF, OWNLOOK }; // (whose look it is: none; one all alike share; a relief of some kind; one thing's alone)
enum : i32 { LOOK_SKIN = 1, KIND_PLAIN = 2 }; /* (src/paints.js numbers it first) */ enum : i32 { M_MAP, M_ROUGH, M_METAL, M_BUMP, M_GLOW, M_ALPHA, M_AO, M_NORMAL, MAPS };
enum : i32 { DID_TINT = 1, DID_CABIN = 2, DID_LAMP = 4, DID_HEAT = 8, DID_LIVERY = 16, DID_COLOUR = 32, DID_PBR = 64, DID_RELIEF = 128, DID_MASK = 256, DID_SCREEN = 512 }; // (what has been laid over it)
struct Coat {
  double c[3], glow[3], glowK, rough, metal, cc, ccRough, sheen, sheenC[3], sheenRough, opacity, env, bump, alphaTest, offF, offU, ao, grime;
  i32 type, side, f, blend, src, dst, map[MAPS], look, kind, user, relief, whose, trait, pad[4]; // (look, user: equal numbers, the same; kind: its shader's; relief: which; trait: what its shader does beyond that, show.h TR_*)
  i32 did, base, own, heat, livery, mask, ver, told; // (base: the paint it was made from, itself if asked for; own: not to be shared, whose; told: described)
  bool is(i32 k) const { return f & k; }
  bool adds() const { return blend == 2; }
};
struct Asked { i32 shop, name, nargs; double* args; }; // (args: [kind, value] each, table.mjs's kinds)
struct Pic { i32 channel, neutral, w, h, flip, srgb; u8* px; }; // (px: only a palette's few texels are here)
static List<Coat> C; static List<Asked> AK; static List<Pic> PX; static i32 owned = 0;
static const Coat& coat(int k) { return C.p[k]; }
static bool sameAsk(const Asked& a, int shop, int name, int n, const double* args) { if (a.shop != shop || a.name != name || a.nargs != n) return false; for (int i = 0; i < n * 2; i++) if (!(a.args[i] == args[i] || (a.args[i] != a.args[i] && args[i] != args[i]))) return false; return true; }
enum : i32 { UNUSED = -2, MIX = 64 }; static List<i32> FREE; static u32 mixed = 0; // (mixed: numbers are drawn from a block of MIX unused ones)
static int paintNew() {
  if (!mixed) { C.add(); AK.add(); return C.n - 1; }
  if (!FREE.n) for (int i = 0; i < MIX; i++) { FREE.add() = C.n; C.add().told = 1; AK.add().shop = UNUSED; }
  mixed ^= mixed << 13; mixed ^= mixed >> 17; mixed ^= mixed << 5; const int i = (int)(mixed % (u32)FREE.n), k = FREE.p[i]; FREE.p[i] = FREE.p[--FREE.n]; memset(C.p + k, 0, sizeof(Coat)); memset(AK.p + k, 0, sizeof(Asked)); return k;
}
static void paintGone(int k) { if (!mixed) { C.n--; AK.n--; return; } C.p[k].told = 1; AK.p[k].shop = UNUSED; FREE.add() = k; } // (the newest)
static int paintAsk(int shop, int name, int n, const double* args) {
  for (int i = 0; i < AK.n; i++) if (AK.p[i].shop >= 0 && sameAsk(AK.p[i], shop, name, n, args)) return i;
  const int k = paintNew(); Asked& a = AK.p[k]; a.shop = shop; a.name = name; a.nargs = n; a.args = (double*)halloc(n * 16 + 8); memcpy(a.args, args, n * 16); C.p[k].base = k; return k;
}
static int paintKit(int name, int colour = -1) { if (name > KIT_MATTE && name != KIT_DUCT && name != KIT_LEATHER) colour = -1; const double a[2] = {1, (double)colour}; return paintAsk(3, name, colour < 0 ? 0 : 1, a); }
// stored paint k, on a part of this colour
static int paintStored(int k, int colour) {
  const Paint& p = F.C[k]; double* a = anew<double>(p.nargs * 2 + 1); for (int i = 0; i < p.nargs; i++) { const Arg& z = F.Z[p.arg + i]; a[i * 2] = z.kind; a[i * 2 + 1] = z.v; if (z.kind == 3) { a[i * 2] = 1; a[i * 2 + 1] = colour; } if (z.kind == 4) a[i * 2 + 1] = paintStored((int)z.v, colour); }
  return paintAsk(p.shop, p.name, p.nargs, a);
}
// a paint like k, to be changed (or, own: nobody else's)
static int paintFrom(int k, bool own = false) { const int q = paintNew(); Coat& o = C.p[q]; o = C.p[k]; o.told = 1; o.ver = 0; if (own) o.own = ++owned; AK.p[q].shop = -1; return q; }
static bool sameCoat(const Coat& a, const Coat& b) { return !differs(&a, &b, (const char*)&a.ver - (const char*)&a); }
// ...the one just made (k), or one there already that is the same
static int paintSettled(int k) { for (int i = 0; i < C.n; i++) if (i != k && AK.p[i].shop == -1 && sameCoat(C.p[i], C.p[k])) { paintGone(k); return i; } return k; }
// nothing but a colour, white
static Coat plain(bool unlit = false) { Coat o; memset(&o, 0, sizeof o); o.base = -1; o.told = 1; for (int i = 0; i < 3; i++) o.c[i] = 1; o.glowK = o.opacity = o.env = o.bump = o.ao = o.sheenRough = 1; o.grime = 0.32; o.rough = 1; o.type = unlit ? BASIC : STANDARD; o.f = P_WRITES | P_TESTS | P_FOG | P_TONED; o.blend = 1; o.src = 204; o.dst = 205; o.kind = KIND_PLAIN; o.relief = -1; return o; }
// a small fitting's paint (steel, rubber, brushed metal...), from further off than a hangar's: only its colour, how rough and how much a metal. Five numbers each
struct Fitting { i32 paint; double v[5]; }; static List<Fitting> FITS;
static const Fitting* fittingOf(int k) { for (int i = 0; i < FITS.n; i++) if (FITS.p[i].paint == k) return FITS.p + i; return 0; }
// a panel's needles: its face's paint, tinted by their colours, its glow too (none: plain; lit by nothing)
static int paintTinted(int base, bool unlit) {
  if (base >= 0) { const int k = paintFrom(base); C.p[k].f |= P_TINTED; C.p[k].did |= DID_TINT; return paintSettled(k); }
  const int k = paintNew(); AK.p[k].shop = -1; Coat& o = C.p[k]; o = plain(unlit); o.rough = unlit ? 1 : 0.45; o.metal = unlit ? 0 : 0.1; o.f |= P_TINTED; o.did = unlit ? 0 : DID_TINT; return paintSettled(k);
}
static int pictureOf(int channel, int neutral = 0) { if (!PX.n) PX.add(); Pic& p = PX.add(); p.channel = channel; p.neutral = neutral; return PX.n - 1; }
// a panel's screens: a picture the page draws, that only glows (dark) or is lit as well
static int paintScreens(const Panel& w) {
  const int pic = pictureOf(0), k = paintTinted(-1, false), q = paintNew(); Coat& o = C.p[q]; o = C.p[k]; AK.p[q].shop = -1; double glow = 0; for (int i = 0; i < w.screens; i++) glow = hi(glow, numsOf(F.V[w.screen + i]).glow); const bool dark = w.how & 1;
  o.f &= ~P_TINTED; o.did = DID_SCREEN; o.rough = 0.6; o.metal = 0; for (int i = 0; i < 3; i++) { o.c[i] = dark ? 0 : 1; o.glow[i] = 1; } o.glowK = glow; o.map[M_GLOW] = pic; if (!dark) o.map[M_MAP] = pic; o.own = ++owned; return q;
}
}
EX(pictureNew) int pictureNew(int channel, int neutral) { return build::pictureOf(channel, neutral); } // (neutral: one that changes nothing)
EX(pictureSmall) void pictureSmall(int k, const u8* d, int w, int h, int flip, int srgb) { build::Pic& p = build::PX.p[k]; if (!p.px) p.px = (u8*)halloc(w * h * 4); memcpy(p.px, d, w * h * 4); p.w = w; p.h = h; p.flip = flip; p.srgb = srgb; }
struct Ask5 { i32 paint, shop, name, nargs; const double* args; }; struct Asks { i32 n; const Ask5* a; };
EX(paintsWanted) const Asks* paintsWanted() { using namespace build; Asks* o = anew<Asks>(1); Vec<Ask5> L; for (int i = 0; i < C.n; i++) if (!C.p[i].told) { bool ready = true; const Asked& a = AK.p[i]; for (int k = 0; k < a.nargs; k++) if (a.args[k * 2] == 4 && !C.p[(int)a.args[k * 2 + 1]].told) ready = false; if (ready) L.push({i, a.shop, a.name, a.nargs, a.args}); } o->n = L.n; o->a = L.p; return o; }
EX(paintGiven) void paintGiven(int k, const double* d, const i32* w) { build::Coat& o = build::C.p[k]; memcpy(&o, d, 24 * 8); memcpy(&o.type, w, 20 * 4); o.told = 1; }
EX(paintFitting) void paintFitting(int k, const double* v) { using namespace build; if (fittingOf(k)) return; Fitting& f = FITS.add(); f.paint = k; memcpy(f.v, v, 40); C.p[k].f |= P_FITTING; }
EX(paintAt) const build::Coat* paintAt(int k) { return build::C.p + k; }
EX(paintsMixed) void paintsMixed(int seed) { build::mixed = (u32)seed; } // (before the first)
EX(paintSize) int paintSize() { return sizeof(build::Coat); }
// the paints of part `word` at a detail, in a colour: asked for
EX(partPaints) void partPaints(int word, int detail, int colour) { using namespace build; const Part* p = F.part(word); if (!p) return; const Tree& t = F.T[p->tree[detail]]; for (int i = t.first; i < t.first + t.n; i++) { const Node& n = F.N[i]; if (n.kind == K_PANEL) { const int w = F.W[n.paint].paint; if (w >= 0) paintStored(w, colour); } else if (n.paint >= 0) paintStored(n.paints > 1 ? F.L[n.paint] : n.paint, colour); } }

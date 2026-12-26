// A paint as a record: its numbers, its pictures, what its shader does beyond them. Described by the page (src/paints.js); the vehicles' (paint.h) are asked for
// by name and made from each other, the game's (kern/things.h) handed over as they are.
#pragma once
#include "build/list.h"
namespace build {
enum : i32 { P_CLEAR = 1, P_WRITES = 2, P_TESTS = 4, P_TINTED = 8, P_FLAT = 16, P_FOG = 32, P_ONEPASS = 64, P_OFFSET = 128, P_TONED = 256, P_PALETTE = 512, P_FITTING = 1024 };
enum : i32 { BASIC, STANDARD, PHYSICAL }; enum : i32 { FRONT, BACK, BOTH }; enum : i32 { PLAINLOOK, SHAREDLOOK, RELIEF, OWNLOOK }; // (whose look it is: none; one all alike share; a relief of some kind; one thing's alone)
enum : i32 { LOOK_SKIN = 1, KIND_PLAIN = 2 }; /* (src/paints.js numbers it first) */ enum : i32 { M_MAP, M_ROUGH, M_METAL, M_BUMP, M_GLOW, M_ALPHA, M_AO, M_NORMAL, MAPS };
enum : i32 { DID_TINT = 1, DID_CABIN = 2, DID_LAMP = 4, DID_HEAT = 8, DID_LIVERY = 16, DID_COLOUR = 32, DID_PBR = 64, DID_RELIEF = 128, DID_MASK = 256, DID_SCREEN = 512 }; // (what has been laid over it)
// what a paint is beyond its numbers (Coat.trait; src/paints.js): the shader's own features, and which surface a boat's relief is
enum : i32 { TR_SKIN = 1, TR_CANOPY = 2, TR_DECAL = 4, TR_FINISH = 8, TR_RELIEF = 16, TR_TINT = 32, TR_NAV = 64 /* a lamp that flashes */, TR_BOAT = 8 /* (from this bit: its number + 1) */ };
struct Coat {
  double c[3], glow[3], glowK, rough, metal, cc, ccRough, sheen, sheenC[3], sheenRough, opacity, env, bump, alphaTest, offF, offU, ao, grime;
  i32 type, side, f, blend, src, dst, map[MAPS], look, kind, user, relief, whose, trait, pad[4]; // (look, user: equal numbers, the same; kind: its shader's; relief: which; trait: what its shader does beyond that, show.h TR_*)
  i32 did, base, own, heat, livery, mask, ver, told; // (base: the paint it was made from, itself if asked for; own: not to be shared, whose; told: described)
  bool is(i32 k) const { return f & k; }
  bool adds() const { return blend == 2; }
};
struct Pic { i32 channel, neutral, w, h, flip, srgb; u8* px; }; // (px: only a palette's few texels are here)
OF_PLACE(List<Pic>, thePictures)
#define PIX ::build::thePictures()
static const double* LINEAR = 0; // (an sRGB byte's light, as the renderer decodes it)
static int pictureOf(int channel, int neutral = 0) { if (!PIX.n) PIX.add(); Pic& p = PIX.add(); p.channel = channel; p.neutral = neutral; return PIX.n - 1; }
}
EX(pictureNew) int pictureNew(int channel, int neutral) { return build::pictureOf(channel, neutral); } // (neutral: one that changes nothing)
EX(pictureSmall) void pictureSmall(int k, const u8* d, int w, int h, int flip, int srgb) { build::Pic& p = PIX.p[k]; if (!p.px) p.px = (u8*)halloc(w * h * 4); memcpy(p.px, d, w * h * 4); p.w = w; p.h = h; p.flip = flip; p.srgb = srgb; }
EX(linearGiven) void linearGiven(const double* d) { AtHome s; double* q = (double*)halloc(256 * 8); memcpy(q, d, 256 * 8); hfree((void*)build::LINEAR); build::LINEAR = q; }

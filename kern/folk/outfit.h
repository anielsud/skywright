// Who wears what (each kind of crew's clothes, colours and headgear), what their cloth, skin, leather and glass are like to the light, and what a seat asks of whoever sits in it:
// the numbers the works have for it (kern/build/seats.h sitterAt, a row a sitter) as the rig's (rig.h Set).
#pragma once
#include "folk/cloth.h"
namespace fig {
// the words these are told in, each a number here: the kinds of crew, what is held (as rig.h C_), then what a seat says besides
#define FOLKWORDS(X) X(jet) X(space) X(light) X(warbird) X(racer) X(heli) X(medic) X(driver) X(mx) X(sport) X(boat) X(airline) X(none) X(stick) X(cyclic) X(yoke) X(wheel) X(bars) X(crew) X(pilot) X(pedals) X(floor) X(grip) X(attack) X(f16)
#define N_(n) N_##n,
enum Word : i32 { FOLKWORDS(N_) NWORDS, KINDS_OF = N_none };
#undef N_
static const char WORDNAMES[] = FOLKWORDS(S_);
// colours 0xrrggbb, -1: none. bulk: a pressure suit's stand-off from the body; gloveT: a glove's thickness
#define OUTFITSET(X) X(head) X(suit) X(suit2) X(trim) X(boot) X(glove) X(helmet) X(helmet2) X(visor) X(cups) X(cap) X(vest) X(epaulettes) X(mask) X(harness) X(mic) X(glasses) X(stripes) X(tee) X(shorts) X(shirt) X(bigBoots) X(hump) X(bulk) X(gloveT)
struct Outfit { double head = 0, suit = -1, suit2 = -1, trim = -1, boot = -1, glove = -1, helmet = -1, helmet2 = -1, visor = -1, cups = -1, cap = -1, vest = -1, epaulettes = -1, mask = 0, harness = 0, mic = 0, glasses = 0, stripes = 0, tee = 0, shorts = 0, shirt = 0, bigBoots = 0, hump = 0, bulk = 0, gloveT = 0; };
static const char OUTFITNAMES[] = OUTFITSET(S_);
#define COUNT_(n) +1
static_assert(sizeof(Outfit) == 8 * (OUTFITSET(COUNT_)), "a number for each name, in their order");
#undef COUNT_
static const Outfit OUTFITS[KINDS_OF] = {
  /* jet */ {.head = H_JET, .suit = 0x56603f, .suit2 = 0x3e4531, .trim = 0x2a2c2e, .boot = 0x1a1a1a, .glove = 0x3b2e25, .helmet = 0xdfe2e4, .helmet2 = 0x4d5560, .visor = 0x8a6a1e, .mask = 1, .harness = 1},
  /* space */ {.head = H_SPACE, .suit = 0xe9e9e4, .suit2 = 0xd4d4ce, .trim = 0x8a9099, .boot = 0xe2e2dc, .glove = 0xf0f0ea, .helmet = 0xf2f2ee, .helmet2 = 0xc8102e, .visor = 0xb08a2a, .bulk = 0.024, .gloveT = 0.004},
  /* light */ {.head = H_HEADSET, .suit = 0x2f5d8a, .suit2 = 0xb9a57d, .trim = 0x2a2c2e, .boot = 0x3b2a1e, .cups = 0x26282b, .glasses = 1},
  /* warbird */ {.head = H_LEATHER, .suit = 0x6b4a2e, .suit2 = 0x5a5f45, .trim = 0xd8d2c2, .boot = 0x2a1d14, .glove = 0x4a3322, .harness = 1},
  /* racer */ {.head = H_JET, .suit = 0xf2f2ee, .suit2 = 0xc8102e, .trim = 0x15161a, .boot = 0x15161a, .glove = 0x15161a, .helmet = 0xf2b705, .helmet2 = 0x15161a, .visor = 0x1b2127, .harness = 1},
  /* heli */ {.head = H_JET, .suit = 0xd9531c, .suit2 = 0x3d3f44, .trim = 0xd9dcdf, .boot = 0x1a1a1a, .glove = 0x1d1e20, .helmet = 0xf2f2ee, .helmet2 = 0xc8102e, .visor = 0x14191e, .harness = 1, .mic = 1, .stripes = 1},
  /* medic */ {.head = H_JET, .suit = 0x2e7d32, .suit2 = 0x2b2d31, .trim = 0xd9dcdf, .boot = 0x1a1a1a, .glove = 0x1d1e20, .helmet = 0xf2f2ee, .helmet2 = 0x2e7d32, .visor = 0x14191e, .harness = 1, .mic = 1, .stripes = 1},
  /* driver */ {.head = H_ROAD, .suit = 0xc8102e, .suit2 = 0x15161a, .trim = 0xf2f2ee, .boot = 0x15161a, .glove = 0x15161a, .helmet = 0xe8601c, .helmet2 = 0x15161a, .visor = 0x101418, .harness = 1, .stripes = 1},
  /* mx: a motocross kit (a jersey, goggles under a peaked helmet, big boots) */ {.head = H_MX, .suit = 0xe8601c, .suit2 = 0x2b2d31, .trim = 0xf2f2ee, .boot = 0xf2f2ee, .glove = 0x15161a, .helmet = 0xf2f2ee, .helmet2 = 0xe8601c, .visor = 0xd9761c, .stripes = 1, .bigBoots = 1},
  /* sport: road-racing leathers */ {.head = H_ROAD, .suit = 0x1d4e89, .suit2 = 0xf2f2ee, .trim = 0xc8102e, .boot = 0x15161a, .glove = 0x15161a, .helmet = 0xf2f2ee, .helmet2 = 0x1d4e89, .visor = 0x1b2127, .stripes = 1, .hump = 1},
  /* boat: a life jacket over a T-shirt and shorts */ {.head = H_CAP, .suit = 0x2f5d8a, .suit2 = 0x6f7f8f, .trim = 0x15161a, .boot = 0x7a4a2c, .cap = 0xf2f2ee, .vest = 0xf26a1b, .glasses = 1, .tee = 1, .shorts = 1},
  /* airline */ {.head = H_HEADSET, .suit = 0xf2f2f0, .suit2 = 0x1b2433, .trim = 0x15161a, .boot = 0x111111, .cups = 0x26282b, .epaulettes = 0xd4a82a, .shirt = 1}};
static const int SKINS[4] = {0xe0ac8a, 0xb07a55, 0x7a4b32, 0xf0c8a8}, HAIRS[4] = {0x2b1d14, 0x4a3020, 0x111111, 0x8a6a3a};

// ---- what each of a figure's materials is like, a row each for gfx/materials/crew_low.mat (kinds): roughness, metalness, specular; its sheen's colour and roughness; a clear coat and
// its roughness, whose fine relief (0 cloth, 1 skin, 2 rubber, 3 hair, 4 paint, 99 none)
static const float NORELIEF = 99; static const float KINDROWS[NMAT][12] = {
  /* cloth */ {0.86f, 0, 1, 0, 0.35f, 0.35f, 0.35f, 0.55f, 1e-4f, 1, 0, 0}, /* skin */ {0.5f, 0, 0.45f, 0, 0.7f * 0.62f, 0.7f * 0.3f, 0.7f * 0.22f, 0.35f, 0.06f, 0.45f, 1, 0}, /* a helmet's paint */ {0.28f, 0.05f, 1, 0, 0, 0, 0, 1, 1, 0.04f, 4, 0},
  /* a visor's glass */ {0.04f, 0.65f, 1, 0, 0, 0, 0, 1, 1, 0.02f, NORELIEF, 0}, /* gloves, boots */ {0.62f, 0, 1, 0, 0, 0, 0, 1, 0.25f, 0.45f, 2, 0}, /* buckles */ {0.32f, 1, 1, 0, 0, 0, 0, 1, 0, 0, NORELIEF, 0}, /* hair */ {0.55f, 0, 1, 0, 0.5f, 0.45f, 0.4f, 0.3f, 1e-4f, 1, 3, 0},
  /* a space helmet's gold mirror */ {0.04f, 0.95f, 1, 0, 0, 0, 0, 1, 1, 0.02f, NORELIEF, 0}, /* the film under it */ {1, 0, 1, 0, 0, 0, 0, 1, 0, 0, NORELIEF, 0}};

// ---- a seat
struct Sat { crew::Set s; Vec<double> obs, loft; i32 nObs; bool seated, helmed, rides, qr, toe, f16; }; // (obs: what is round it; loft: a ride's saddle and bodywork)
// what is held where the vehicle doesn't say (rig space)
static void usual(crew::Set& s, int ctl) {
  switch (ctl) {
    case crew::C_STICK: s.sticky = -0.1; s.stickz = -0.44; s.stickLen = 0.36; s.hasThr = 1; s.thrx = -0.3; s.thry = 0.06; s.thrz = -0.12; s.thrLen = 0.17; break; // (between the knees; the throttle on the left console)
    case crew::C_CYCLIC: s.sticky = -0.12; s.stickz = -0.42; s.stickLen = 0.42; s.collx = -0.27; s.colly = 0.02; s.collz = 0.1; s.collLen = 0.42; break; // (the collective beside the seat, raised with the throttle)
    case crew::C_YOKE: s.basey = -0.3; s.basez = -0.62; s.colLen = 0.62; s.yokeR = 0.15; break;
    case crew::C_WHEEL: s.coly = 0.28; s.colz = -0.52; s.tilt = 0.42; s.wheelR = 0.19; s.nSpoke = 3; s.sp0 = PI / 2; s.sp1 = PI * 1.18; s.sp2 = PI * 1.82; break; // (its spokes from 3 o'clock, anticlockwise)
    default: break; }
}
static i32* WORDMAP = 0; // (the works' words as these)
static inline int wordOf(double w) { return w > 0 && WORDMAP ? WORDMAP[(int)w] : -1; }
// what someone in outfit o holding ctl is asked by the seat in row d (from its pegs on; 0: no seat). own: with the seat and the vehicle's own controls, not only its pegs and bodywork
static void seatOf(const Outfit& o, int ctl, const double* d, bool stands, bool eye, bool own, bool real, Sat& S) {
  crew::Set& s = S.s; memset(&s, 0, sizeof s); const double none = __builtin_nan(""); S.nObs = 0; S.seated = S.helmed = S.rides = S.qr = S.toe = S.f16 = false; S.obs = {}; S.loft = {}; const int h = (int)o.head;
  s.ctl = ctl; s.stand = stands; s.eye = eye; s.bulk = o.bulk; s.vest = o.vest >= 0; s.light = o.tee || o.shirt; s.shorts = o.shorts; s.hump = o.hump; s.bigBoots = o.bigBoots; s.helm = h == H_SPACE ? 2 : h == H_JET || h == H_ROAD || h == H_MX ? 1 : 0; s.gloveT = real ? o.gloveT : 0;
  usual(s, ctl); s.pedZ = -0.86; s.pedY = -0.34; s.a0 = s.b0 = s.a1 = s.b1 = s.a2 = s.b2 = s.a3 = s.b3 = none; s.peg0x = -0.24; s.peg1x = 0.24; s.peg0y = s.peg1y = -0.62; s.groundY = -1.1; if (!d) return;
  const auto x = [&] { return *d++; }; const auto num = [&](double& to) { const double v = x(); if (v == v && own) { to = v; S.helmed = true; } }; const auto at = [&](double* to) { const double a = x(), b = x(), c = x(); if (a == a && own) { to[0] = a; to[1] = b; to[2] = c; S.helmed = true; return true; } return false; };
  if (x()) for (double* q : (double*[2]){&s.peg0x, &s.peg1x}) for (int c = 0; c < 3; c++) q[c] = x(); { const double v = x(); if (v == v) s.groundY = v; }
  if (x()) { double q[5]; for (double& v : q) v = x(); const int feet = wordOf(x()); if (own) { S.seated = true; s.seat = 1; s.panTop = q[0]; s.backZ = q[1]; s.seatTilt = q[2]; s.backTop = q[3]; s.floor = q[4]; s.pedals = feet == N_pedals; s.oqw = 1; s.os = 1; } }
  at(&s.colx); at(&s.stickx); at(&s.collx); if (at(&s.thrx)) s.hasThr = 1; at(&s.basex); num(s.tilt); num(s.stickLen); num(s.collLen); num(s.pedZ); num(s.pedY); num(s.thrLen); num(s.colLen); double f = 0; num(f); S.qr = f != 0; f = 0; num(f); S.toe = f != 0; S.f16 = wordOf(x()) == N_f16 && own;
  for (double* q : (double*[3]){&s.a0, &s.a2, &s.a3}) { const double a = x(), b = x(); if (a == a && own) { q[0] = a; q[1] = b; S.helmed = true; } }
  if (const int n = (int)x()) { const int m = (int)x(); double p[4]; for (double& v : p) v = x(); if (own && S.seated) { S.nObs = n - 1; memcpy(S.obs.add(m), d, m * 8); s.ox = p[0]; s.oy = p[1]; s.oz = p[2]; s.os = p[3]; } d += m; }
  if (x()) { S.rides = true; s.ride = 1; const auto secs = [&] { const int n = (int)*d; memcpy(S.loft.add(1 + n * 6), d, (1 + n * 6) * 8); d += 1 + n * 6; }; secs(); for (int k = (int)x(); k > 0; k--) secs(); s.grip = wordOf(x()) == N_grip; s.rideLean = x(); if (x()) { s.hasGrips = 1; for (double* q : (double*[2]){&s.gripLx, &s.gripRx}) for (int c = 0; c < 3; c++) q[c] = x(); }
    const double hz = x(), hip = x(), knee = x(); s.hz0 = hz == hz ? hz : 0; s.hip = hip == hip ? hip : 1.66; s.knee = hip == hip ? knee : 1.85; s.attack = wordOf(x()) == N_attack; }
}
}

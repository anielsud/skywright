// What a flight's frame draws: one list, and one call that has all of it written, on one tape, which the page (src/showK.js) or a phone hands to the renderer once. A thing drawn is put
// in the list when its layer is made (Shown: which kind of frame it has, its struct, its place among the rest) and taken out when the layer goes. What it is drawn by (its numbers v, whether it
// is to be seen) is written where it lies, with no call; what all of them are drawn by (the camera, the light, the clocks: Common) once a frame.
//   whose    each place has a pen, an arena and a heap of its own, and so has the session (here.h). The list is the session's, and so is the tape; each line is written in the place it is of
//   order    a line's place, and between two of the same place the one put in first
//   run      the frame a line was last asked for (its layer is up, and said so): any other isn't written
//   kept     a layer's struct starts by clearing its tape and the arena (Kit::begin), but what the lines before it wrote must lie still till the renderer has read it: each
//            line's records go to the end of one tape, and the arena starts again after what is used of it (Held)
#pragma once
#include "townFrames.h"
#include "debris.h"
#include "rigs.h"
#include "rooms.h"
#include "airside.h"
#include "standing.h"
#include "sited.h"
#include "partsShown.h"
namespace game {
enum Drawn { D_THINGS, D_GROUND, D_SQUARES, D_AIR, D_SLOTS, D_DOME, D_CUMULUS, D_DECKS, D_CLOUDSEA, D_DROPS, D_FLARE, D_SEA, D_RIBBONS, D_FALLS, D_FARLAND, D_TREES, D_CANOPY, D_EFFECTS, D_FLASH, D_SCREEN, D_SHADE, D_HUD, D_BEAMS, D_CITY, D_HOMES, D_TRACKS, D_RIVER, D_LADDER, D_STOOD, D_ROAM, D_THRONG, D_TUNNEL, D_HANGAR, D_AIRSIDE, D_SITED, D_PARTS }; // (showK.js DRAWN)
// cam: there is a camera (2: with a view; its place at, how much nearer its field of view brings things, a pixel's size a metre off, its projection, the World in its eyes, and one by the other); the sun in a cabin, the dark, the lamps' clock and night (build/coats.h);
// all: nothing left for a later frame; air: the frame's air (its white balance: CANOPY)
struct Common { double cam, at[3], wide, pix, P[16], V[16], pv[16], sun[4], dark, flash[2], all, air;
  void both() { for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) pv[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3]; }
};
struct Shown { double run, on, v[32], out[6], place; void* p; Kit* kit; i32 kind, id; OnePlace* home; }; // (home: whose; the first 42 as the page writes and reads them: showK.js)
struct Account { double id, end, n[9], draws, meshes; }; // (a line that wrote or made something: where on the tape it ends, in words, and the page's counts: Kit)
struct Show { Common c; double now, at, told, tape, words, count, doing; Row<Shown*> L; }; // (now: the frame's number; at, told: where the lines' accounts are, how many; tape, words, count: the records; doing: the line being written, 0 none)

// ---- the arena, a frame long: Kit::begin starts it again, and finds it starting after what the lines before used
struct Held {
  Slab *first, *at, *rest; bool on; // (first: as it was; at: the slab that is part used; rest: a slab made of what is left of it)
  void open() { if (on) close(); areset(); if (aFirst && aFirst->next && aFirst->next->next) { atrim(); } first = aFirst; at = rest = 0; on = true; } // (more than two of its slabs in use: a big frame's, given back)
  // what is used of it so far stays
  void keep() {
    if (!aCur || (rest && aCur == rest && aAt == (uptr)rest + 16)) return; if (!first) first = aFirst; if (aEnd - aAt < 16) aalloc(16);
    Slab* const s = aCur; const uptr a = aAt; link(); at = s == rest ? at : s; Slab* n = (Slab*)a; n->n = (u32)(aEnd - a - 16); n->next = at->next; rest = n; aFirst = n; aOpen(n);
  }
  void link() { if (rest) at->next = rest->next; } // (what was opened after the rest of a slab comes after the slab)
  void close() { if (!on) return; link(); if (!first) first = aFirst; aFirst = first; rest = at = 0; on = false; aCur = 0; aAt = aEnd = 0; areset(); }
};
OF_PLACE(Held, theHeld)
#define HELD ::game::theHeld()
static Tape SHOWN;
static void join(Tape& t, const Tape& o) { if (!o.n) return; const int c = t.count; u32* p = t.rec(0, o.n - 2) - 2; memcpy(p, o.w, o.n * 4); t.count = c + o.count; } // (a line's records after those before it)

static bool differ4(const double* a, double* was) { bool d = false; for (int k = 0; k < 4; k++) if (!(a[k] == was[k])) { d = true; was[k] = a[k]; } return d; }
static void drawLine(Shown& l, const Common& c) {
  const bool on = l.on != 0; const double* v = l.v; void* const p = l.p; const bool seen = on && c.cam;
  switch (l.kind) {
    case D_THINGS: case D_STOOD: case D_ROAM: case D_AIRSIDE: case D_SITED: { // v: its clock, the wind (3), what it is of, a rig's lamps (which are lit, or 0: as they were; 5 numbers), nothing left for later
      Now f; f.on = seen; f.t = v[0]; memcpy(f.eye, c.at, 24); f.wide = c.wide; f.pix = c.pix; memcpy(f.wind, v + 1, 24); memcpy(f.sun, c.sun, 32); f.dark = c.dark; memcpy(f.flash, c.flash, 16); memcpy(f.pv, c.pv, 128); f.cam = c.cam > 1; f.of = v[4]; f.lampOn = v[5]; memcpy(f.lampU, v + 6, 40); f.all = v[11] != 0 || c.all != 0;
      l.kit->begin(); if (l.kind == D_STOOD) stood::frame(*(Stood*)p, f); else if (l.kind == D_ROAM) debris::frame(*(Roam*)p, f); else if (l.kind == D_AIRSIDE) airside::frame(*(airside::Airside*)p, f); else if (l.kind == D_SITED) sited::frame(*(sited::Sited*)p, f); else ((Things*)p)->frame(f); l.out[0] = (double)(uptr)((Things*)p)->now; break; }
    case D_TUNNEL: l.kit->begin(); rooms::tunnelNow(*(Chamber*)p, on, v); break; case D_HANGAR: l.kit->begin(); rooms::hangarNow(*(Chamber*)p, on, v, c.P, l.out); break; // v: rooms.h
    case D_THRONG: ((Throng*)p)->frame(on); l.out[0] = ((Throng*)p)->tiles; break;
    case D_GROUND: ground::frame(*(Ground*)p, on, (CloseUp*)(uptr)v[0]); break; // v: the squares round the camera (closeup.h), for the layers that draw one
    case D_SQUARES: { Sheets* H = (Sheets*)p; Soil& s = *(Soil*)(uptr)v[0]; const Stage& S = *(const Stage*)(uptr)v[1]; H->track = H->mat[mat::track_low] ? (const ::Track*)(uptr)s.track : 0; for (int k = 0; k < 3; k++) { H->trackPic[k][0] = S.pic(pic::track_d + k); H->trackPic[k][1] = S.read(pic::track_d + k); } H->tubePic[0] = S.pic(pic::tunnel); H->tubePic[1] = S.read(pic::tunnel); H->now.grit[0] = S.pic(pic::grit); H->now.grit[1] = S.read(pic::grit) | aniso(S.sharp()); soilTo(*H, s, H->mat[mat::squares_pave] || H->mat[mat::squares_pave_wet] ? S.pic(pic::lots) : 0, S.read(pic::lots) | aniso(S.sharp()), v[2] != 0, v + 3); rims(*H, s); shades(*H, s, c.at); H->frame(on); break; } // v: the World's ground, the Stage, whether fine cliffs are in the squares; the photograph in tiles round the camera (src/nearPhoto.js): the picture, how it is read, what of it is in, one over its side (0: none)
    case D_AIR: { Air* a = (Air*)p; a->w = (Weather*)(uptr)v[0]; a->w->give(*a); if (a->tables) for (int k = 0; k < a->tables->n; k++) if (a->tables->p[k]->w == a->w) a->tables->p[k]->give(a); a->step(); l.out[0] = a->up; break; }
    case D_SLOTS: { Air* a = (Air*)p; a->t.clear(); if (v[0]) a->told = 0; a->globals(); PEN.t.clear(); join(PEN.t, a->t); break; }
    case D_DOME: ((Dome*)p)->frame(on); break;
    case D_CUMULUS: ((Cumulus*)p)->frame(on); break;
    case D_DECKS: ((Decks*)p)->frame(on); break;
    case D_CLOUDSEA: ((CloudSea*)p)->frame(on); break;
    case D_DROPS: memcpy(((Drops*)p)->st, v, 16); ((Drops*)p)->frame(on); break; // v: a flake's size, half the picture's height
    case D_FLARE: memcpy(((Flare*)p)->st, v, 72); ((Flare*)p)->frame(on); break; // v: post-processing is on; where the sun is on the screen (2), how much of it is seen, the picture's shape, its colour (3), how much like film
    case D_SEA: { Sea* s = (Sea*)p; s->begin(); s->frame((int)v[0], (const Window*)(uptr)v[1], (const FarWater*)(uptr)v[2], v[3]); s->end(); break; } // v: which groups show, where the squares are drawn (window.h), the outer tiles' water, how high the picture is
    case D_RIBBONS: memcpy(((Ribbons*)p)->st, v, 16); ((Ribbons*)p)->frame(on); break; // v: how many corners of it, the picture's height
    case D_FALLS: ((Falls*)p)->frame(on); break;
    case D_FARLAND: l.kit->begin(); farSoil(*(FarLand*)p); ((FarLand*)p)->frame(seen, c.P, c.V, (const FarWater*)(uptr)v[0]); break; // v: the outer tiles' water, and so their squares (farWater.h; 0: none yet)
    case D_TREES: { grove::Trees* t = (grove::Trees*)p; t->off = (int)v[9]; t->frame(v, on, v[6] != 0, (int)v[7], (int)v[8]); l.out[0] = t->captured; l.out[1] = t->captured && t->stones; l.out[2] = t->g->cut; l.out[3] = t->nModels; l.out[4] = t->nGrass; break; } // v: the eye (3), how far the models reach, the wind's clock, how far the grass does, whether that's to be seen, the renderer's last frame, the pictures' layer
    case D_CANOPY: { // v: where the camera is (2), how far it is sunk, meshes a frame, the ground's white balance (4; 0 first: none); then as last told
      const double* wb = ((const Air*)(uptr)c.air)->wb; double b[4] = {v[4] * wb[0], v[5] * wb[1], v[6] * wb[2], v[7]}; if (!v[8]) b[0] = b[1] = b[2] = b[3] = 1; canopy::Canopy* q = (canopy::Canopy*)p; if (differ4(b, l.v + 9)) { for (int k = 0; k < 4; k++) q->wb[k] = (float)b[k]; q->dirty = 1; } q->frame(v[0], v[1], on, v[2], (int)v[3]); break; }
    case D_EFFECTS: { float k[6]; for (int i = 0; i < 6; i++) k[i] = (float)v[1 + i]; l.kit->begin(); ((Effects*)p)->frame(*(const Fx*)(uptr)v[0], on, k); break; } // v: the particles, their light, their shade
    case D_FLASH: l.kit->begin(); ((Flash*)p)->frame((const Fx*)(uptr)v[0], on, v[1] != 0); break; // v: the particles, a night
    case D_SCREEN: l.kit->begin(); ((Screen*)p)->frame((const Sonic*)(uptr)v[0]); break; // v: the vehicle's hot air (its other numbers: Screen::now)
    case D_SHADE: l.kit->begin(); l.out[0] = ((SoftShadow*)p)->frame(); break; // (out: 1: another outline of it is wanted first)
    case D_HUD: l.kit->begin(); ((Hud*)p)->frame(); break;
    case D_LADDER: ((Ladder*)p)->frame(on, *(const LadderIn*)v); break; // v: LadderIn
    case D_BEAMS: l.kit->begin(); ((Beams*)p)->frame(*(const Nav*)(uptr)v[0], on, v + 1); break; // v: the lamps, where they are carried (16)
    case D_CITY: towns::city(*(City*)p, v, c.at, true); break; // v: townFrames.h
    case D_HOMES: towns::homes(*(Homes*)p, v, c.at, true); break;
    case D_PARTS: partsShown::frame(*(PartsDraw*)p, seen, c.at, v[0]); break; // v: the clock the signals go by
    case D_TRACKS: towns::rails(*(Tracks*)p, v, c.at, true); break; case D_RIVER: towns::river(*(River*)p, on); break;
  }
}

// ---- the places the lines are of (here.h): each has its own arena and pen, made ready as the frame first comes to one of its lines, and the arena put back at its end
EX(showNew) Show* showNew() { AtHome s; Show* S = (Show*)halloc(sizeof(Show)); memset((void*)S, 0, sizeof *S); return S; }
// a line, put in at its place, and taken out
EX(showPut) Shown* showPut(Show* S, int kind, void* p, OnePlace* home, double place, int id) {
  AtHome s; Shown* l = (Shown*)halloc(sizeof(Shown)); memset((void*)l, 0, sizeof *l); l->p = p; l->kit = (Kit*)p; l->kind = kind; l->home = home ? home : placeNow(); /* (none: the session) */ l->place = place; l->id = id; S->L.push(l); int k = S->L.n - 1; for (; k && S->L.p[k - 1]->place > place; k--) S->L.p[k] = S->L.p[k - 1]; S->L.p[k] = l; return l;
}
EX(showOut) void showOut(Show* S, Shown* l) { int k = 0; while (k < S->L.n && S->L.p[k] != l) k++; if (k == S->L.n) return; for (; k < S->L.n - 1; k++) S->L.p[k] = S->L.p[k + 1]; S->L.n--; hfree(l); }
// a camera from where it is, which way it looks and how wide, as the renderer takes it: its place in the World (16, a column at a time), its projection (depth -1 to 1), and all of it for the lines. fov: degrees up and down; tall: the picture's height, pixels
struct Lens { double world[16], P[16]; };
EX(showLens) const Lens* showLens(Show* S, const double* at, const double* q, double fov, double aspect, double near, double far, double tall) {
  static Lens L; memset((void*)&L, 0, sizeof L); const Qt t = {q[0], q[1], q[2], q[3]}; const V3 ax[3] = {rot({1, 0, 0}, t), rot({0, 1, 0}, t), rot({0, 0, 1}, t)}, e = get(at); Common& c = S->c; memset(c.V, 0, sizeof c.V); for (int k = 0; k < 3; k++) { put(L.world + k * 4, ax[k]); c.V[k] = ax[k].x; c.V[4 + k] = ax[k].y; c.V[8 + k] = ax[k].z; c.V[12 + k] = -dot(ax[k], e); } put(L.world + 12, e); L.world[15] = c.V[15] = 1;
  const double half = fov * PI / 360, h = fcos(half) / fsin(half); L.P[0] = h / aspect; L.P[5] = h; L.P[10] = -(far + near) / (far - near); L.P[11] = -1; L.P[14] = -2 * far * near / (far - near); memcpy(c.P, L.P, sizeof c.P); c.cam = 2; put(c.at, e); c.wide = fov / 60; c.pix = tall > 0 ? 2 / h / tall : 0; return &L;
}
// a frame: the lines that were asked for in it, each in its place, on one tape. after: from the line after that one on (the page's: what threw is left out, the rest drawn)
EX(showFrame) void showFrame(Show* S, const Shown* after) {
  if (!after && S->c.cam > 1) S->c.both();
  OnePlace* const from = placeNow(); SHOWN.clear(); static Row<Account> T; static Row<OnePlace*> been; been.n = 0; const auto come = [&](OnePlace* p) { turnTo(p); for (int b = 0; b < been.n; b++) if (been.p[b] == p) return; { AtHome s; been.push(p); } HELD.open(); PEN.t.clear(); }; come(from); T.n = 0; S->told = S->words = S->count = 0; int k = 0; if (after) { while (k < S->L.n && S->L.p[k] != after) k++; k++; }
  for (; k < S->L.n; k++) {
    Shown& l = *S->L.p[k]; if (l.run != S->now) continue; S->doing = l.id; come(l.home);
    const Tape* t = &PEN.t; PEN.t.clear(); drawLine(l, S->c); HELD.keep(); AtHome s;
    const bool wrote = t->n > 0; if (wrote) join(SHOWN, *t); if (l.kind != D_AIR && l.kind != D_SLOTS) { Kit& K = *l.kit; bool made = false; for (const double x : K.n) made = made || x; if (wrote || made) { Account q; q.id = l.id; q.end = SHOWN.n; memcpy(q.n, K.n, sizeof q.n); memset(K.n, 0, sizeof K.n); q.draws = K.has[DRAW].n; q.meshes = K.has[MESH].n; T.push(q); } }
    else if (wrote) { Account q = {}; q.id = l.id; q.end = SHOWN.n; T.push(q); }
    S->told = T.n; S->words = SHOWN.n; S->count = SHOWN.count; S->tape = (double)(uptr)SHOWN.w; S->doing = 0; S->at = (double)(uptr)T.p;
  }
  for (int b = 0; b < been.n; b++) { turnTo(been.p[b]); HELD.close(); } turnTo(from);
}
// what of a line streams and isn't drawing (the towns' and the city's meshes sent, the railways'): a page frame the renderer skips, the camera at x, y, z. Its records are on its pen
EX(showStream) void showStream(Shown* l, double x, double y, double z) { const double eye[3] = {x, y, z}; switch (l->kind) { case D_CITY: towns::city(*(City*)l->p, l->v, eye, false); break; case D_HOMES: towns::homes(*(Homes*)l->p, l->v, eye, false); break; case D_TRACKS: towns::rails(*(Tracks*)l->p, l->v, eye, false); break; default: PEN.t.clear(); } }
}

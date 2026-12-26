// What a flight's frame draws: one list, and one call that has all of it written, on one tape, which the page (src/showK.js) or a phone hands to the renderer once. A thing drawn is put
// in the list when its layer is made (Shown: which kind of frame it has, its struct, its place among the rest) and taken out when the layer goes. What it is drawn by (its numbers v, whether it
// is to be seen) is written where it lies, with no call; what all of them are drawn by (the camera, the light, the clocks: Common) once a frame.
//   whose    each place has a pen, an arena and a heap of its own, and so has the session (here.h). The list is the session's, and so is the tape; each line is written in the place it is of
//   order    a line's place, and between two of the same place the one put in first
//   run      the frame a line was last asked for (its layer is up, and said so): any other isn't written
//   kept     a layer's struct starts by clearing its tape and the arena (Kit::begin), but what the lines before it wrote must lie still till the renderer has read it: each
//            line's records go to the end of one tape, and the arena starts again after what is used of it (Held)
#pragma once
namespace game {
enum Drawn { D_THINGS, D_LAND, D_CHUNKS, D_AIR, D_SLOTS, D_DOME, D_CUMULUS, D_DECKS, D_CLOUDSEA, D_DROPS, D_FLARE, D_SEA, D_RIBBONS, D_FALLS, D_FARLAND, D_TREES, D_CANOPY, D_EFFECTS, D_FLASH, D_SCREEN, D_SHADE, D_HUD, D_BEAMS, D_CITY, D_HOMES, D_TRACKS, D_RIVER, D_LADDER }; // (showK.js DRAWN)
// cam: there is a camera (2: with a view; its place at, how much nearer its field of view brings things, a pixel's size a metre off, its projection, the World in its eyes, and one by the other); the sun in a cabin, the dark, the lamps' clock and night (build/coats.h);
// all: nothing left for a later frame; air: the frame's air (its white balance: LAND, CANOPY)
struct Common { double cam, at[3], wide, pix, P[16], V[16], pv[16], sun[4], dark, flash[2], all, air; };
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
// the streets' window (stream.h) as this frame's chunks left it, if that is another than the page has told (its version): the ground that comes after them is cut, or whole again, in the same frame as they come and go
static const Stream* newer(const double* v) { const Stream* s = (const Stream*)(uptr)v[0]; return s && (double)s->ver != v[1] ? s : 0; }
static void drawLine(Shown& l, const Common& c) {
  const bool on = l.on != 0; const double* v = l.v; void* const p = l.p; const bool seen = on && c.cam;
  switch (l.kind) {
    case D_THINGS: { // v: its clock, the wind (3), what it is of, a rig's lamps (which are lit, or 0: as they were; 5 numbers), nothing left for later
      Now f; f.on = seen; f.t = v[0]; memcpy(f.eye, c.at, 24); f.wide = c.wide; f.pix = c.pix; memcpy(f.wind, v + 1, 24); memcpy(f.sun, c.sun, 32); f.dark = c.dark; memcpy(f.flash, c.flash, 16); memcpy(f.pv, c.pv, 128); f.cam = c.cam > 1; f.of = v[4]; f.lampOn = v[5]; memcpy(f.lampU, v + 6, 40); f.all = v[11] != 0 || c.all != 0;
      l.kit->begin(); ((Things*)p)->frame(f); l.out[0] = (double)(uptr)((Things*)p)->now; break; }
    case D_LAND: case D_CHUNKS: { // v: the paving now, the photos' white balances as the World has them (how many, where: which four of the bank, then its numbers), told as the light is drawn; the streets' stream, its version as the page has it, which four of the bank their window is (-1 none); out: how many heights the skirts want (chunks.h), the stream's version
      land::Land* L = (land::Land*)l.kit; const double *b = (const double*)(uptr)v[2], *wb = ((const Air*)(uptr)c.air)->wb; for (int k = 0; k < (int)v[1]; k++, b += 5) { float* q = L->now + (int)b[0]; for (int e = 0; e < 3; e++) q[e] = (float)(b[1 + e] * wb[e]); q[3] = (float)b[4]; } if (const Stream* s = l.kind == D_LAND ? newer(v + 3) : 0) { float* q = L->now + land::BITS_AT * 4; for (int w = 0; w < WIN_U; w++) { *q++ = (float)(s->bits[w] & 0xffff); *q++ = (float)(s->bits[w] >> 16); } if (v[5] >= 0) { q = L->now + (int)v[5]; q[0] = (float)(s->wx * s->S); q[1] = (float)(s->wz * s->S); q[2] = (float)s->S; q[3] = WIN_N; } }
      L->begin(); if (l.kind == D_LAND) L->frame(on, (int)v[0]); else { Chunks* C = (Chunks*)p; C->frame(on, (int)v[0]); l.out[0] = C->pts.n / 2; l.out[1] = C->s->ver; } break; }
    case D_AIR: { Air* a = (Air*)p; a->w = (Weather*)(uptr)v[0]; a->w->give(*a); if (a->tables) for (int k = 0; k < a->tables->n; k++) if (a->tables->p[k]->w == a->w) a->tables->p[k]->give(a); a->step(); l.out[0] = a->up; break; }
    case D_SLOTS: { Air* a = (Air*)p; a->t.clear(); if (v[0]) a->told = 0; a->globals(); PEN.t.clear(); join(PEN.t, a->t); break; }
    case D_DOME: ((Dome*)p)->frame(on); break;
    case D_CUMULUS: ((Cumulus*)p)->frame(on); break;
    case D_DECKS: ((Decks*)p)->frame(on); break;
    case D_CLOUDSEA: ((CloudSea*)p)->frame(on); break;
    case D_DROPS: memcpy(((Drops*)p)->st, v, 16); ((Drops*)p)->frame(on); break; // v: a flake's size, half the picture's height
    case D_FLARE: memcpy(((Flare*)p)->st, v, 72); ((Flare*)p)->frame(on); break; // v: post-processing is on; where the sun is on the screen (2), how much of it is seen, the picture's shape, its colour (3), how much like film
    case D_SEA: { Sea* s = (Sea*)p; s->begin(); if (!s->made) s->make(); s->frame((int)v[0], (const Chunks*)(uptr)v[1]); s->end(); break; } // v: which groups show, the layout's chunks
    case D_RIBBONS: ((Ribbons*)p)->frame(on); break;
    case D_FALLS: ((Falls*)p)->frame(on); break;
    case D_FARLAND: { const float o[4] = {(float)v[2], (float)v[3], (float)v[4], 0}; l.kit->begin(); ((FarLand*)p)->frame(seen, c.P, c.V, (u32)v[0], (u32)v[1], o); break; } // v: its mask and how that is read, where the mask lies (3)
    case D_TREES: { grove::Trees* t = (grove::Trees*)p; t->frame(v, on, v[6] != 0, (int)v[7], (int)v[8]); l.out[0] = t->captured; l.out[1] = t->captured && t->stones; l.out[2] = t->g->cut; l.out[3] = t->nModels; l.out[4] = t->nGrass; break; } // v: the eye (3), how far the models reach, the wind's clock, how far the grass does, whether that's to be seen, the renderer's last frame, the pictures' layer
    case D_CANOPY: { // v: where the camera is (2), how far it is sunk, meshes a frame, the ground's white balance (4; 0 first: none); then as last told
      const double* wb = ((const Air*)(uptr)c.air)->wb; double b[4] = {v[4] * wb[0], v[5] * wb[1], v[6] * wb[2], v[7]}; if (!v[8]) b[0] = b[1] = b[2] = b[3] = 1; canopy::Canopy* q = (canopy::Canopy*)p; if (differ4(b, l.v + 9)) { for (int k = 0; k < 4; k++) q->wb[k] = (float)b[k]; q->dirty = 1; } q->frame(v[0], v[1], on, v[2], (int)v[3]); break; }
    case D_EFFECTS: { float k[6]; for (int i = 0; i < 6; i++) k[i] = (float)v[1 + i]; l.kit->begin(); ((Effects*)p)->frame(*(const Fx*)(uptr)v[0], on, k); break; } // v: the particles, their light, their shade
    case D_FLASH: l.kit->begin(); ((Flash*)p)->frame((const Fx*)(uptr)v[0], on, v[1] != 0); break; // v: the particles, a night
    case D_SCREEN: l.kit->begin(); ((Screen*)p)->frame((const Sonic*)(uptr)v[0]); break; // v: the vehicle's hot air (its other numbers: Screen::now)
    case D_SHADE: l.kit->begin(); l.out[0] = ((SoftShadow*)p)->frame(); break; // (out: 1: another outline of it is wanted first)
    case D_HUD: l.kit->begin(); ((Hud*)p)->frame(); break;
    case D_LADDER: ((Ladder*)p)->frame(on, *(const LadderIn*)v); break; // v: LadderIn
    case D_BEAMS: l.kit->begin(); ((Beams*)p)->frame(*(const Nav*)(uptr)v[0], on, v + 1); break; // v: the lamps, where they are carried (16)
    case D_CITY: ((City*)p)->frame(v, 1); break;
    case D_HOMES: ((Homes*)p)->frame(v, 1); break;
    case D_TRACKS: { double a[7]; memcpy(a, v, sizeof a); const u32* B = (const u32*)(uptr)v[7]; if (const Stream* s = newer(v + 9)) { B = s->bits; a[3] = s->wx * s->S; a[4] = s->wz * s->S; a[5] = s->S; a[6] = WIN_N; } l.kit->begin(); ((Tracks*)p)->frame(a, B, (int)v[8], true); break; } // v: the camera (2), on, the streets' window (4), its bits and how many words of them, their stream and its version
    case D_RIVER: { const float t[4] = {(float)v[0], (float)v[1], (float)v[2], (float)v[3]}; l.kit->begin(); ((River*)p)->frame(on, t); break; }
  }
}

// ---- the places the lines are of (here.h): each has its own arena and pen, made ready as the frame first comes to one of its lines, and the arena put back at its end
#ifdef __wasm__
IMPORT(now) void p_now(OnePlace* p); // (the page is told, 0 the session: what it is asked from here is asked for that place)
#else
static void p_now(OnePlace*) {}
#endif
static void goTo(OnePlace* p); static OnePlace* placeNow(); static OnePlace* placeId(OnePlace* p);
static void turnTo(OnePlace* p) { if (placeNow() == p) return; goTo(p); p_now(placeId(p)); }
EX(showNew) Show* showNew() { AtHome s; Show* S = (Show*)halloc(sizeof(Show)); memset((void*)S, 0, sizeof *S); return S; }
// a line, put in at its place, and taken out
EX(showPut) Shown* showPut(Show* S, int kind, void* p, OnePlace* home, double place, int id) {
  AtHome s; Shown* l = (Shown*)halloc(sizeof(Shown)); memset((void*)l, 0, sizeof *l); l->p = p; l->kit = kind == D_CHUNKS ? (Kit*)((Chunks*)p)->L : (Kit*)p; l->kind = kind; l->home = home ? home : placeNow(); /* (none: the session) */ l->place = place; l->id = id; S->L.push(l); int k = S->L.n - 1; for (; k && S->L.p[k - 1]->place > place; k--) S->L.p[k] = S->L.p[k - 1]; S->L.p[k] = l; return l;
}
EX(showOut) void showOut(Show* S, Shown* l) { int k = 0; while (k < S->L.n && S->L.p[k] != l) k++; if (k == S->L.n) return; for (; k < S->L.n - 1; k++) S->L.p[k] = S->L.p[k + 1]; S->L.n--; hfree(l); }
// a frame: the lines that were asked for in it, each in its place, on one tape. after: from the line after that one on (the page's: what threw is left out, the rest drawn)
EX(showFrame) void showFrame(Show* S, const Shown* after) {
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
}

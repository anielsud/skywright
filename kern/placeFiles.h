// A place's files: which there are, asked for all at once by one call out (fileAsk), each opened as soon as what it needs is in, a missing or a wrong one ending the load by its name. What the
// page still opens itself (the browser's picture decoder, the parts whose readers are JavaScript) is handed to it one at a time, in the order of FILE (p_place). The website's side of the two calls:
// src/realworld.js; the app's: tools/native/app/store.h.
// Then the squares and what their index names, the far city, where it starts (ldFrom), and what the page has of its own to get ready (MODELS on). The order of all that is here: what is asked for at once, what waits for what, and, last of all, the page told to put up that the World is being built (READY), then DONE: build it.
//   ldOpen      asks for the files; ldFile: one came (its bytes, this load's from then on), there is none, or it failed (why, as text); ldOpened: the page's answer to OPEN; ldShut: it is over
//   fileAsk     (id, path from the site's address, urgency: the higher the sooner). An id is LOAD * the load's number + the file's, so an answer to a load that is over finds nothing
#pragma once
#ifdef __wasm__
IMPORT(fileAsk) void fileAsk(u32 id, const char* path, double urgency);
IMPORT(placeDoes) void p_place(u32 load, int what, int k, double x);
#else
extern "C" void fileAsk(u32 id, const char* path, double urgency); // (tools/native/app/store_app.cpp)
extern "C" void p_place(u32, int, int, double) __attribute__((weak));
void p_place(u32, int, int, double) {}
#endif
} namespace game { static bool lateFile(u32 id, int state, u8* b, u32 n); } namespace squares { static void fileIn(u32 id, int state, u8* b, u32 n); } namespace nature {
struct Loading {
  enum { DATA = PlaceData::FILES, PHOTO = DATA, PHOTO_FAR, CITY, BRIDGES, STAMPS, SQUARES, FITS, FARCITY, STREETS, STATUE, SIDE, LOTS, LAMPS, TRAINS, TRACK, HOMES, FILES, MODELS = 24, PICTURES, CARS, ATLAS, BLOCKS, READY, WHOLE = 31, LOAD = 4096 };
  // (MODELS to READY: the page's own, told and answered as the files it opens: what stands at a place, the vehicle's pictures, the street cars, the walls' pictures; the photographs as the chip holds them (once the rest is in); that the World is being built, on the screen)
  enum { OPEN, SHARE, DONE, FAILED }; // (what the page is told: open file k (WHOLE: the data is whole); x of the files the bar counts are in; everything is; it ended, ldWhy)
  enum { IS_CITY = 1, HAS_STATUE = 2, SERVED = 4, WANT_MAP = 8, WANT_BLOCKS = 16, HAVE = 32, KEPT = 64, LATE = 128, HAS_RAILS = 256, HAS_HOMES = 512 }; // (what a file is for; LATE: asked for once what names it is in; SERVED: there is a server to ask past the browser's store; WANT_MAP: the streets' picture, to be painted into the photograph; WANT_BLOCKS: the photographs as the chip holds them; HAVE: the place's data is in from before; KEPT: and its World)
  struct Kind { const char* name; u16 only; bool must, bar, stamped, site; }; // (bar: the loading bar counts it; stamped: once more, straight from the server, if it won't open: a browser may have kept one from before an update; site: named from the site's address)
  static constexpr Kind FILE[FILES] = {
    {"meta.json", 0, true, true}, {"hi.bin.gz", 0, true, true}, {"far.bin.gz", 0, true, true}, {"cover.png", 0, true, true}, {"osm.json", 0, true, true}, {"geo.bin", 0, false, true}, {"", LATE, true, false},
    {"hi.jpg", 0, true, true}, {"far.jpg", 0, true, true}, {"city.bin.gz", IS_CITY, true, true},
    {"bridges.bin.gz", IS_CITY, false, false}, {"src/stamps.js", 0, true, false, false, true},
    {"squares.json", 0, true, false}, {"buildings.gz", LATE, true, false}, {"farcity.bin.gz", LATE, true, false}, {"groundmap.png", WANT_MAP | IS_CITY, false, false}, {"assets/landmarks/liberty.glb", HAS_STATUE, false, true, false, true},
    {"roadside.bin.gz", 0, true, false, true}, {"lots.bin.gz", IS_CITY, false, false}, {"lamps.bin.gz", IS_CITY, false, false}, {"trains.bin.gz", HAS_RAILS, false, false}, {"track.bin.gz", IS_CITY, false, false}, {"homes.bin.gz", HAS_HOMES, true, false}};
  enum State : u8 { NO, ASKED, CAME, GIVEN, IN, NONE }; // (not of this place; on its way; here; with the page; opened; there is none and it does without)
  Loading* next; PlaceData* P; u32 num; bool over, busy, whole, told; u16 wants; u8 tier; u32 parts; i32 from; double at0[2]; State at[FILES]; u8* b[FILES]; u32 n[FILES]; bool again[FILES]; char dir[64], photo[64], why[400], path[260]; // (told: of READY; parts: which of the page's own are still to come; from: where it starts: 0 nothing asked for, 1 at at0, 2 on the road; -1: asked)

  static int put(char* o, int i, int most, const char* s) { while (*s && i < most - 1) o[i++] = *s++; o[i] = 0; return i; }
  const char* pathOf(int k, bool fresh = false) { const char* f = k == PlaceData::FINE ? P->fine : k == PHOTO ? photo : k == BRIDGES && !tier ? "bridges-low.bin.gz" : FILE[k].name; int i = put(path, 0, 260, FILE[k].site ? "" : dir); if (k == FITS || k == FARCITY) { const SquaresIndex& Q = P->more->squares; i = put(path, i, 260, Q.dir); i = put(path, i, 260, f); i = put(path, i, 260, "?v="); put(path, i, 260, k == FITS ? Q.fits : Q.far); return path; } i = put(path, i, 260, f); if (fresh) put(path, i, 260, "?sky-dl=1"); return path; }
  void ask(int k, bool fresh = false) { at[k] = ASKED; fileAsk(num * LOAD + k, pathOf(k, fresh), k == PlaceData::META ? 2 : FILE[k].must ? 1 : 0); }
  void drop(int k) { hfree(b[k]); b[k] = 0; n[k] = 0; }
  void fail(const char* a, const char* s = "") { if (over) return; put(why, put(why, 0, 400, a), 400, s); over = true; p_place(num, FAILED, 0, 0); }

  void begin() {
    const Stored& S = *P->more; const bool held = wants & HAVE; whole = held; if (wants & KEPT) from = 0;
    for (int k = held ? SQUARES : 0; k < FILES && !over; k++) { const u16 o = FILE[k].only; if ((wants & o) == o && !(k == SIDE && S.side.on) && !(k == LOTS && S.lots.on) && !(k == LAMPS && S.lamps.on) && !(k == TRAINS && S.trains.on) && !(k == TRACK && S.track.on) && !(k == HOMES && S.homes.on) && !(k == SQUARES && S.squares.on) && !(k == STATUE && S.statue.g.file)) ask(k); }
    parts = 1u << MODELS | 1u << PICTURES | 1u << CARS | 1u << ATLAS; for (int k = MODELS; k <= ATLAS && !over; k++) p_place(num, OPEN, k, 0); if (held) more();
  }
  // the squares' index opened as soon as it is here, for what it names; and where it starts, once that is known
  void more() {
    Stored& S = *P->more; if (at[SQUARES] == CAME && !open(SQUARES)) return; if (at[SQUARES] == ASKED) { give(); return; }
    if (S.squares.on && S.squares.n && !S.squares.bed && !S.fits.on && at[FITS] == NO) { if (!S.squares.fits[0]) { char t[200]; put(t, put(t, put(t, 0, 200, dir), 200, S.squares.dir), 200, "buildings.gz: the index names none (tools/bake/fits.mjs, then squares_index.mjs)"); fail(t); return; } ask(FITS); }
    if ((wants & IS_CITY) && !S.far.on && at[FARCITY] == NO && !(wants & KEPT)) ask(FARCITY);
    if (from > 0 && (from == 1 || (wants & HAVE) || at[PlaceData::OSM] == IN)) { if (from == 2) roadHint(*P, at0); from = -1; } give();
  }
  void bar() { int in = 0, all = 0; for (int k = 0; k < FILES; k++) if (FILE[k].bar && at[k] != NO) { all++; in += at[k] != ASKED; } p_place(num, SHARE, 0, (double)in / all); }
  // the data's own: meta.json before any, the residuals after the heights they are of
  bool may(int k) const { return at[k] == CAME && (k == PlaceData::META || at[PlaceData::META] == IN) && (k != PlaceData::FINE || at[PlaceData::HI] == IN); }
  void data() {
    for (bool on = true; on && !over;) { on = false; for (int k = 0; k < DATA && !over; k++) { if (!may(k)) continue; u8* z = b[k]; b[k] = 0; const bool ok = pdTake(P, k, z, n[k]); at[k] = ok ? IN : NONE; on = true;
      if (!ok && FILE[k].must) fail(dir, P->why); else if (k == PlaceData::META && P->fineToo) ask(PlaceData::FINE); } }
  }
  // the next for the page: one at a time, once every file the bar counts and all the data is in
  void give() {
    if (over || busy) return; for (int k = 0; k < DATA; k++) if (at[k] == ASKED || at[k] == CAME) return; for (int k = DATA; k < FILES; k++) if (FILE[k].bar && at[k] == ASKED) return;
    if (at[PHOTO] == CAME) { busy = true; at[PHOTO] = at[PHOTO_FAR] = GIVEN; p_place(num, OPEN, PHOTO, 0); return; } // (the two together)
    if (!whole) { busy = whole = true; p_place(num, OPEN, WHOLE, 0); return; }
    if (at[STAMPS] == CAME) { if (!open(STAMPS)) return; } else if (at[STAMPS] == ASKED) return;
    for (int k = CITY; k < FILES; k++) { if (at[k] == ASKED) return; if (at[k] != CAME) continue; if (k == STREETS) { busy = true; at[k] = GIVEN; p_place(num, OPEN, k, 0); return; } if (!open(k)) return; }
    if (parts) return; if (wants & WANT_BLOCKS) { wants &= (u16)~WANT_BLOCKS; parts = 1u << BLOCKS; p_place(num, OPEN, BLOCKS, 0); return; }
    if (!told) { told = true; parts = 1u << READY; p_place(num, OPEN, READY, 0); return; } over = true; p_place(num, DONE, 0, 0);
  }
  // one of the rest opened here (placeOpen.h); false: it won't, and the load is over, or its server asked for it once more
  bool open(int k) {
    static constexpr u8 KIND[FILES - CITY] = {Stored::CITY, Stored::BRIDGES, Stored::STAMPS, Stored::SQUARES, Stored::FITS, Stored::FAR, 0, Stored::STATUE, Stored::SIDE, Stored::LOTS, Stored::LAMPS, Stored::TRAINS, Stored::TRACK, Stored::HOMES}; u8* z = b[k]; b[k] = 0; if (openStored(P, KIND[k - CITY], z, n[k])) { at[k] = IN; return true; }
    if (FILE[k].stamped && (wants & SERVED) && !again[k]) { again[k] = true; put(why, put(why, put(why, 0, 400, pathOf(k)), 400, ": "), 400, P->more->why); ask(k, true); return false; } char t[300]; put(t, put(t, 0, 300, pathOf(k)), 300, k == FARCITY ? " is missing or was not made for this game: " : ": "); fail(t, P->more->why); return false;
  }
  void file(int k, int state, u8* z, u32 m) {
    if (over || k >= FILES || at[k] != ASKED) { hfree(z); return; } b[k] = z; n[k] = m;
    if (state) { if (again[k]) { drop(k); fail(why); return; } at[k] = NONE; if (FILE[k].must) { char t[200]; u32 i = 0; for (; z && i < m && i < 199; i++) t[i] = z[i]; t[i] = 0; drop(k); if (state == 1) fail(pathOf(k), ": 404"); else fail(t); return; } drop(k); } else at[k] = CAME;
    if (FILE[k].bar) bar(); data(); if (!over) more();
  }
  // (what the page is told it hears in mid-call: it shuts the load, or answers, after)
  // s: why it wouldn't open (0: it did)
  void opened(int k, const char* s) {
    if (over) return; if (k >= MODELS && k <= READY) { if (s) { fail(s); return; } parts &= ~(1u << k); give(); return; } busy = false; if (k == WHOLE) { if (s) { fail(s); return; } give(); return; } drop(k); if (k == PHOTO) { drop(PHOTO_FAR); at[PHOTO_FAR] = IN; }
    if (!s) at[k] = IN; else { fail(s); return; } give();
  }
};
static Loading*& loads() { static Loading* L = 0; return L; }
static Loading* loadOf(u32 num) { Loading* L = loads(); while (L && L->num != num) L = L->next; return L; }
// dir: the place's folder; photo: its detailed photograph's file at this tier; wants: the bits above, but the place's own. Then where it starts (ldFrom: at x, z; road: where 'On the road' starts there), and ldGo
EX(ldOpen) u32 ldOpen(PlaceData* P, const char* dir, const char* photo, int tier, int wants) {
  InLand s; static u32 count = 0; Loading* L = (Loading*)halloc(sizeof(Loading)); memset((void*)L, 0, sizeof *L); L->P = P; L->num = ++count; L->put(L->dir, 0, 64, dir); L->put(L->photo, 0, 64, photo);
  L->tier = (u8)tier; L->wants = (u16)((wants & (Loading::SERVED | Loading::WANT_MAP | Loading::WANT_BLOCKS | Loading::HAVE | Loading::KEPT)) | (P->spot.city ? Loading::IS_CITY : 0) | (P->spot.statue ? Loading::HAS_STATUE : 0) | (P->spot.rails ? Loading::HAS_RAILS : 0) | (P->spot.homes ? Loading::HAS_HOMES : 0)); L->next = loads(); loads() = L; return L->num;
}
EX(ldFrom) void ldFrom(u32 num, double x, double z, int road) { if (Loading* L = loadOf(num)) { L->from = road ? 2 : 1; L->at0[0] = x; L->at0[1] = z; } }
EX(ldAt) const double* ldAt(u32 num) { Loading* L = loadOf(num); return L && L->from ? L->at0 : 0; } // (where it starts, about: x, z; 0: it wasn't said)
EX(ldGo) void ldGo(u32 num) { InLand s; if (Loading* L = loadOf(num)) L->begin(); }
EX(ldFile) void ldFile(u32 id, int state, u8* b, u32 n) { if (id >> 30) { squares::fileIn(id, state, b, n); return; } /* (a square's: squareRun.h) */ if (id < Loading::LOAD) { game::lateFile(id, state, b, n); return; } /* (no load's: placeTrees.h) */ InLand s; Loading* L = loadOf(id / Loading::LOAD); if (L) L->file(id % Loading::LOAD, state, b, n); else hfree(b); }
EX(ldOpened) void ldOpened(u32 num, int k, const char* why) { InLand s; if (Loading* L = loadOf(num)) L->opened(k, why); }
EX(ldWhy) const char* ldWhy(u32 num) { Loading* L = loadOf(num); return L ? L->why : 0; }
// a file's bytes, for who opens it (the app: the website's page keeps those it opens, and hands over none)
EX(ldBytes) const u8* ldBytes(u32 num, int k) { Loading* L = loadOf(num); return L && k >= 0 && k < Loading::FILES ? L->b[k] : 0; }
EX(ldShut) void ldShut(u32 num) { InLand s; for (Loading** q = &loads(); *q; q = &(*q)->next) if ((*q)->num == num) { Loading* L = *q; *q = L->next; for (int k = 0; k < Loading::FILES; k++) hfree(L->b[k]); hfree(L); return; } }

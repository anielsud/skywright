// A place's files: which there are, asked for all at once by one call out (fileAsk), each opened as soon as what it needs is in, a missing or a wrong one ending the load by its name. What the
// page still opens itself (the browser's picture decoder, the parts whose readers are JavaScript) is handed to it one at a time, in the order of FILE (p_place). The website's side of the two calls:
// src/realworld.js; the app's: tools/native/app/store.h.
// A start of the game's (START) asks for more: the squares and what their index names, the far city, the cliffs, the layout's chunks about where it starts (ldFrom), and what the page has of its own to get
// ready (MODELS on). The order of all that is here: what is asked for at once, what waits for what, and, last of all, the page told to put up that the World is being built (READY), then DONE: build it.
//   ldOpen      asks for the files; ldFile: one came (its bytes, this load's from then on), there is none, or it failed (why, as text); ldOpened: the page's answer to OPEN; ldShut: it is over
//   fileAsk     (id, path from the site's address, urgency: the higher the sooner). An id is LOAD * the load's number + the file's (NEAR on: the chunks'), so an answer to a load that is over finds nothing
#pragma once
#ifdef __wasm__
IMPORT(fileAsk) void fileAsk(u32 id, const char* path, double urgency);
IMPORT(placeDoes) void p_place(u32 load, int what, int k, double x);
#else
extern "C" void fileAsk(u32 id, const char* path, double urgency); // (tools/native/app/store_app.cpp)
extern "C" void p_place(u32, int, int, double) __attribute__((weak));
void p_place(u32, int, int, double) {}
#endif
} namespace game { static bool lateFile(u32 id, int state, u8* b, u32 n); namespace citystream { static void stripCame(u32 id, int state, u8* b, u32 n); } } namespace squares { static void fileIn(u32 id, int state, u8* b, u32 n); } namespace nature {
struct Loading {
  enum { DATA = PlaceData::FILES, PHOTO = DATA, PHOTO_FAR, CITY, FREE, NET, LAYOUT, SETBACKS, BRIDGES, STAMPS, SQUARES, FITS, FARCITY, CLIFF, STREETS, STATUE, SIDE, FILES, MODELS = 24, PICTURES, CARS, ATLAS, BLOCKS, READY, WHOLE = 31, NEAR = 64, LOAD = 4096 };
  // (FREE: none, never asked for: src/realworld.js, whose text is in the network bake's key, keeps that number's file to itself)
  // (MODELS to READY: the page's own, told and answered as the files it opens: what stands at a place, the vehicle's pictures, the street cars, the walls' pictures; the photographs as the chip holds them (once the rest is in); that the World is being built, on the screen)
  enum { OPEN, SHARE, DONE, FAILED }; // (what the page is told: open file k (WHOLE: the data is whole); x of the files the bar counts are in; everything is; it ended, ldWhy)
  enum { IS_CITY = 1, HAS_STATUE = 2, WANT_NET = 4, WANT_LAYOUT = 8, WANT_SETBACKS = 16, LATE = 32, SERVED = 64, START = 128, WANT_MAP = 256, WANT_BLOCKS = 512, HAVE = 1024, KEPT = 2048, HAS_SQUARES = 4096, HAS_CLIFF = 8192, HAS_STREETS = 16384, HAS_SIDE = 32768 }; // (what a file is for; LATE: asked for once meta.json has named it; SERVED: there is a server to ask past the browser's store; START: a start of the game's; WANT_MAP: the streets' picture, to be painted into the photograph; WANT_BLOCKS: the photographs as the chip holds them; HAVE: the place's data is in from before; KEPT: and its World; HAS_SIDE: a start opens what the old roads left (roadside.h) and none of the old roads: OLD)
  static constexpr double NEAR_D = 2600; static const int NEAR_MOST = LOAD - NEAR; // (m: the chunks this near the start come with the place)
  struct Has { const char* id; u16 what; }; static constexpr Has HAS[4] = {{"nyc", HAS_SQUARES | HAS_STREETS | HAS_SIDE}, {"islands", HAS_SQUARES | HAS_SIDE}, {"canyon", HAS_SQUARES | HAS_SIDE}, {"lauterbrunnen", HAS_SQUARES | HAS_SIDE}}; // (which places have the new ground, the streets' picture, and fine cliffs (the canyon's and Lauterbrunnen's are in their squares). Not in meta.json: that is in the network bake's key)
  struct Kind { const char* name; u16 only; bool must, bar, stamped, site; }; // (bar: the loading bar counts it; stamped: once more, straight from the server, if it won't open: a browser may have kept one from before an update; site: named from the site's address)
  static constexpr Kind FILE[FILES] = {
    {"meta.json", 0, true, true}, {"hi.bin.gz", 0, true, true}, {"far.bin.gz", 0, true, true}, {"cover.png", 0, true, true}, {"osm.json", 0, true, true}, {"roads.bin.gz", 0, true, true}, {"geo.bin", 0, false, true}, {"", LATE, true, false},
    {"hi.jpg", 0, true, true}, {"far.jpg", 0, true, true}, {"city.bin.gz", IS_CITY, true, true}, {"", LATE, false, false}, {"net.bin.gz", WANT_NET, true, false, true},
    {"layout/index.json", WANT_LAYOUT, false, false}, {"setbacks.bin.gz", WANT_SETBACKS | IS_CITY, true, false, true}, {"bridges.bin.gz", IS_CITY, false, false}, {"src/stamps.js", 0, true, false, false, true},
    {"squares.json", START | HAS_SQUARES | WANT_LAYOUT, true, false}, {"buildings.gz", LATE, true, false}, {"farcity.bin.gz", LATE, true, false}, {"cliff.bin.gz", START | HAS_CLIFF, true, false}, {"groundmap.png", START | WANT_MAP | HAS_STREETS | WANT_LAYOUT, false, false}, {"assets/landmarks/liberty.glb", HAS_STATUE, false, true, false, true},
    {"roadside.bin.gz", START | HAS_SIDE | WANT_LAYOUT, true, false, true}};
  static constexpr u16 NEW = START | HAS_SIDE | WANT_LAYOUT; static constexpr bool OLD(int k) { return k == PlaceData::ROADS || k == NET || k == LAYOUT || k == SETBACKS; }
  enum State : u8 { NO, ASKED, CAME, GIVEN, IN, NONE }; // (not of this place; on its way; here; with the page; opened; there is none and it does without)
  Loading* next; PlaceData* P; u32 num; bool over, busy, whole, told; u16 wants; u8 tier; u32 parts; i32 from, nearLeft; double at0[2]; State at[FILES]; u8* b[FILES]; u32 n[FILES]; bool again[FILES]; char dir[64], photo[64], why[400], path[260]; // (told: of READY; parts: which of the page's own are still to come; from: where it starts: 0 nothing asked for, 1 at at0, 2 on the road; -1: asked)

  static int put(char* o, int i, int most, const char* s) { while (*s && i < most - 1) o[i++] = *s++; o[i] = 0; return i; }
  const char* pathOf(int k, bool fresh = false) { const char* f = k == PlaceData::FINE ? P->fine : k == PHOTO ? photo : k == BRIDGES && !tier ? "bridges-low.bin.gz" : FILE[k].name; int i = put(path, 0, 260, FILE[k].site ? "" : dir); if (k == FITS || (k == FARCITY && beside())) { const SquaresIndex& Q = P->more->squares; i = put(path, i, 260, Q.dir); i = put(path, i, 260, f); i = put(path, i, 260, "?v="); put(path, i, 260, k == FITS ? Q.fits : Q.far); return path; } i = put(path, i, 260, f); if (fresh) put(path, i, 260, "?sky-dl=1"); return path; }
  bool beside() const { const SquaresIndex& Q = P->more->squares; return Q.on && Q.n && Q.far[0]; } // (the far city of the buildings on the new streets)
  void ask(int k, bool fresh = false) { at[k] = ASKED; fileAsk(num * LOAD + k, pathOf(k, fresh), k == PlaceData::META ? 2 : FILE[k].must ? 1 : 0); }
  void drop(int k) { hfree(b[k]); b[k] = 0; n[k] = 0; }
  void fail(const char* a, const char* s = "") { if (over) return; put(why, put(why, 0, 400, a), 400, s); over = true; p_place(num, FAILED, 0, 0); }

  void begin() {
    const Stored& S = *P->more; const bool held = wants & HAVE; whole = held; if (wants & START) { P->more->near.free(); if (wants & KEPT) from = 0; } if ((wants & NEW) == NEW) P->noRoads = true;
    for (int k = held ? SQUARES : 0; k < FILES && !over; k++) { const u16 o = FILE[k].only; if ((wants & o) == o && !((wants & NEW) == NEW && OLD(k)) && !(k == SIDE && S.side.on) && !(k == SQUARES && S.squares.on) && !(k == CLIFF && S.cliff.on) && !(k == STATUE && S.statue.g.file)) ask(k); }
    if (wants & START) { parts = 1u << MODELS | 1u << PICTURES | 1u << CARS | 1u << ATLAS; for (int k = MODELS; k <= ATLAS && !over; k++) p_place(num, OPEN, k, 0); } if (held) more();
  }
  // the squares and the layout's index opened as soon as they are here, for what they name; the start's chunks once both are, and where it starts is known
  void more() {
    Stored& S = *P->more; if (at[LAYOUT] == CAME && !open(LAYOUT)) return; if (!(wants & START)) { give(); return; } if (at[SQUARES] == CAME && !open(SQUARES)) return; if (at[SQUARES] == ASKED) { give(); return; }
    if (S.squares.on && S.squares.n && !S.squares.bed && !S.fits.on && at[FITS] == NO) { if (!S.squares.fits[0]) { char t[200]; put(t, put(t, put(t, 0, 200, dir), 200, S.squares.dir), 200, "buildings.gz: the index names none (tools/bake/fits.mjs, then squares_index.mjs)"); fail(t); return; } ask(FITS); }
    if ((wants & IS_CITY) && !S.far.on && at[FARCITY] == NO && !(wants & KEPT)) ask(FARCITY);
    if (from > 0 && at[LAYOUT] != ASKED && (from == 1 || (wants & HAVE) || at[PlaceData::OSM] == IN)) { if (from == 2) roadHint(*P, at0); from = -1; near(); } give();
  }
  void near() {
    Stored& S = *P->more; const Stored::Index& X = S.index; if (!X.text || S.squares.all) return; /* (none of the layout is left) */ NearChunks& N = S.near; const double z = X.size;
    for (int q = 0; q < 2; q++) for (int k = 0; k < X.chunks.n && N.l.n < NEAR_MOST; k++) { const Stored::Chunk& c = X.chunks.p[k]; if (!(q ? c.points && X.mk[0] : c.file) || !(hyp2((c.ix + 0.5) * z - at0[0], (c.iz + 0.5) * z - at0[1]) <= NEAR_D) || S.squares.touches(c.ix * z, c.iz * z, (c.ix + 1) * z, (c.iz + 1) * z)) continue; N.l.push({c.ix, c.iz, q == 1, 0, 0}); }
    nearLeft = N.l.n; int i = 0; for (int q = 0; q < 2; q++) for (int k = 0; k < X.chunks.n && i < N.l.n; k++) { const Stored::Chunk& c = X.chunks.p[k]; const NearChunks::One& o = N.l.p[i]; if (o.points != (q == 1) || o.ix != c.ix || o.iz != c.iz) continue; const Json::Str f = q ? c.pm : c.f; int e = put(path, put(path, 0, 260, dir), 260, "layout/"); for (u32 r = 0; r < f.n && e < 259; r++) path[e++] = (char)f.p[r]; path[e] = 0; fileAsk(num * LOAD + NEAR + i++, path, 0); }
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
    if (nearLeft || parts) return; if (wants & WANT_BLOCKS) { wants &= (u16)~WANT_BLOCKS; parts = 1u << BLOCKS; p_place(num, OPEN, BLOCKS, 0); return; }
    if ((wants & START) && !told) { told = true; parts = 1u << READY; p_place(num, OPEN, READY, 0); return; } over = true; p_place(num, DONE, 0, 0);
  }
  // one of the rest opened here (placeOpen.h); false: it won't, and the load is over, or its server asked for it once more
  bool open(int k) {
    static constexpr u8 KIND[FILES - CITY] = {Stored::CITY, 0, Stored::NET, Stored::LAYOUT, Stored::SETBACKS, Stored::BRIDGES, Stored::STAMPS, Stored::SQUARES, Stored::FITS, Stored::FAR, Stored::CLIFF, 0, Stored::STATUE, Stored::SIDE}; u8* z = b[k]; b[k] = 0; if (openStored(P, KIND[k - CITY], z, n[k])) { at[k] = IN; return true; }
    if (FILE[k].stamped && (wants & SERVED) && !again[k]) { again[k] = true; put(why, put(why, put(why, 0, 400, pathOf(k)), 400, ": "), 400, P->more->why); ask(k, true); return false; } char t[300]; put(t, put(t, 0, 300, pathOf(k)), 300, k == FARCITY ? " is missing or was not made for this game: " : ": "); fail(t, P->more->why); return false;
  }
  void file(int k, int state, u8* z, u32 m) {
    if (k >= NEAR) { if (over || k - NEAR >= P->more->near.l.n || !nearLeft) { hfree(z); return; } if (state) hfree(z); else P->more->near.came(k - NEAR, z, m); if (!--nearLeft) give(); return; }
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
// (tools, tests: a place's old roads opened as before, to bake from or to compare with. It goes when they do)
static bool OLD_ROADS = false; EX(ldOld) void ldOld(int on) { OLD_ROADS = on != 0; }
// dir: the place's folder; photo: its detailed photograph's file at this tier; wants: the bits above, but the place's own. Then, of a start, where it is (ldFrom: at x, z; road: where 'On the road' starts there), and ldGo
EX(ldOpen) u32 ldOpen(PlaceData* P, const char* dir, const char* photo, int tier, int wants) {
  InLand s; static u32 count = 0; Loading* L = (Loading*)halloc(sizeof(Loading)); memset((void*)L, 0, sizeof *L); L->P = P; L->num = ++count; L->put(L->dir, 0, 64, dir); L->put(L->photo, 0, 64, photo);
  L->tier = (u8)tier; for (const Loading::Has& h : Loading::HAS) { int i = 0; while (h.id[i] && h.id[i] == P->id[i]) i++; if (h.id[i] == P->id[i]) wants |= (OLD_ROADS ? h.what & ~Loading::HAS_SIDE : h.what) << 16; }
  L->wants = (u16)((wants & (Loading::WANT_NET | Loading::WANT_LAYOUT | Loading::WANT_SETBACKS | Loading::SERVED | Loading::START | Loading::WANT_MAP | Loading::WANT_BLOCKS | Loading::HAVE | Loading::KEPT)) | (u32)wants >> 16 | (P->spot.city ? Loading::IS_CITY : 0) | (P->spot.statue ? Loading::HAS_STATUE : 0)); L->next = loads(); loads() = L; return L->num;
}
EX(ldFrom) void ldFrom(u32 num, double x, double z, int road) { if (Loading* L = loadOf(num)) { L->from = road ? 2 : 1; L->at0[0] = x; L->at0[1] = z; } }
EX(ldAt) const double* ldAt(u32 num) { Loading* L = loadOf(num); return L && L->from ? L->at0 : 0; } // (where it starts, about: x, z; 0: it wasn't said)
EX(ldGo) void ldGo(u32 num) { InLand s; if (Loading* L = loadOf(num)) L->begin(); }
EX(ldFile) void ldFile(u32 id, int state, u8* b, u32 n) { if (id >> 30) { if (id >> 30 == 1) squares::fileIn(id, state, b, n); else game::citystream::stripCame(id, state, b, n); return; } /* (a square's: squareRun.h; an old street's: cityHost.h) */ if (id < Loading::LOAD) { game::lateFile(id, state, b, n); return; } /* (no load's: placeTrees.h) */ InLand s; Loading* L = loadOf(id / Loading::LOAD); if (L) L->file(id % Loading::LOAD, state, b, n); else hfree(b); }
EX(ldOpened) void ldOpened(u32 num, int k, const char* why) { InLand s; if (Loading* L = loadOf(num)) L->opened(k, why); }
EX(ldWhy) const char* ldWhy(u32 num) { Loading* L = loadOf(num); return L ? L->why : 0; }
// a file's bytes, for who opens it (the app: the website's page keeps those it opens, and hands over none)
EX(ldBytes) const u8* ldBytes(u32 num, int k) { Loading* L = loadOf(num); return L && k >= 0 && k < Loading::FILES ? L->b[k] : 0; }
EX(ldShut) void ldShut(u32 num) { InLand s; for (Loading** q = &loads(); *q; q = &(*q)->next) if ((*q)->num == num) { Loading* L = *q; *q = L->next; for (int k = 0; k < Loading::FILES; k++) hfree(L->b[k]); hfree(L); return; } }

// A place's files: which there are, asked for all at once by one call out (fileAsk), each opened as soon as what it needs is in, a missing or a wrong one ending the load by its name. What the
// page still opens itself (the browser's picture decoder, the parts whose readers are JavaScript) is handed to it one at a time, in the order of FILE (p_place). The website's side of the two calls:
// src/realworld.js; the app's: tools/native/app/store.h.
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
struct Loading {
  enum { DATA = PlaceData::FILES, PHOTO = DATA, PHOTO_FAR, CITY, STATUE, NET, LAYOUT, SETBACKS, BRIDGES, STAMPS, FILES, WHOLE = 31, LOAD = 32 };
  enum { OPEN, SHARE, DONE, FAILED }; // (what the page is told: open file k (WHOLE: the data is whole); x of the files the bar counts are in; everything is; it ended, ldWhy)
  enum { IS_CITY = 1, HAS_STATUE = 2, WANT_NET = 4, WANT_LAYOUT = 8, WANT_SETBACKS = 16, LATE = 32, SERVED = 64 }; // (what a file is for; LATE: asked for once meta.json has named it; SERVED: there is a server to ask past the browser's store)
  struct Kind { const char* name; u8 only; bool must, bar, stamped, site; }; // (bar: the loading bar counts it; stamped: once more, straight from the server, if it won't open: a browser may have kept one from before an update; site: named from the site's address)
  static constexpr Kind FILE[FILES] = {
    {"meta.json", 0, true, true}, {"hi.bin.gz", 0, true, true}, {"far.bin.gz", 0, true, true}, {"cover.png", 0, true, true}, {"osm.json", 0, true, true}, {"roads.bin.gz", 0, true, true}, {"geo.bin", 0, false, true}, {"", LATE, true, false},
    {"hi.jpg", 0, true, true}, {"far.jpg", 0, true, true}, {"city.bin.gz", IS_CITY, true, true}, {"assets/landmarks/liberty.glb", HAS_STATUE, false, true, false, true}, {"net.bin.gz", WANT_NET, true, false, true},
    {"layout/index.json", WANT_LAYOUT, false, false}, {"setbacks.bin.gz", WANT_SETBACKS | IS_CITY, true, false, true}, {"bridges.bin.gz", IS_CITY, false, false}, {"src/stamps.js", 0, true, false, false, true}};
  enum State : u8 { NO, ASKED, CAME, GIVEN, IN, NONE }; // (not of this place; on its way; here; with the page; opened; there is none and it does without)
  Loading* next; PlaceData* P; u32 num; bool over, busy, whole; u8 wants, tier; State at[FILES]; u8* b[FILES]; u32 n[FILES]; bool again[FILES]; char dir[64], photo[64], why[400], path[200];

  static int put(char* o, int i, int most, const char* s) { while (*s && i < most - 1) o[i++] = *s++; o[i] = 0; return i; }
  const char* pathOf(int k, bool fresh = false) { const char* f = k == PlaceData::FINE ? P->fine : k == PHOTO ? photo : k == BRIDGES && !tier ? "bridges-low.bin.gz" : FILE[k].name; int i = put(path, 0, 200, FILE[k].site ? "" : dir); i = put(path, i, 200, f); if (fresh) put(path, i, 200, "?sky-dl=1"); return path; }
  void ask(int k, bool fresh = false) { at[k] = ASKED; fileAsk(num * LOAD + k, pathOf(k, fresh), k == PlaceData::META ? 2 : FILE[k].must ? 1 : 0); }
  void drop(int k) { hfree(b[k]); b[k] = 0; n[k] = 0; }
  void fail(const char* a, const char* s = "") { if (over) return; put(why, put(why, 0, 400, a), 400, s); over = true; p_place(num, FAILED, 0, 0); }

  void begin() { for (int k = 0; k < FILES && !over; k++) { const u8 o = FILE[k].only; if ((wants & o) == o) ask(k); } }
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
    for (int k = CITY; k < STAMPS; k++) { if (at[k] == ASKED) return; if (at[k] != CAME) continue; if (k == STATUE) { busy = true; at[k] = GIVEN; p_place(num, OPEN, k, 0); return; } if (!open(k)) return; }
    over = true; p_place(num, DONE, 0, 0);
  }
  // one of the rest opened here (placeOpen.h); false: it won't, and the load is over, or its server asked for it once more
  bool open(int k) {
    static constexpr u8 KIND[FILES - CITY] = {Stored::CITY, 0, Stored::NET, Stored::LAYOUT, Stored::SETBACKS, Stored::BRIDGES, Stored::STAMPS}; u8* z = b[k]; b[k] = 0; if (openStored(P, KIND[k - CITY], z, n[k])) { at[k] = IN; return true; }
    if (FILE[k].stamped && (wants & SERVED) && !again[k]) { again[k] = true; put(why, put(why, put(why, 0, 400, pathOf(k)), 400, ": "), 400, P->more->why); ask(k, true); return false; } char t[200]; put(t, put(t, 0, 200, pathOf(k)), 200, ": "); fail(t, P->more->why); return false;
  }
  void file(int k, int state, u8* z, u32 m) {
    if (over || k >= FILES || at[k] != ASKED) { hfree(z); return; } b[k] = z; n[k] = m;
    if (state) { if (again[k]) { drop(k); fail(why); return; } at[k] = NONE; if (FILE[k].must) { char t[200]; u32 i = 0; for (; z && i < m && i < 199; i++) t[i] = z[i]; t[i] = 0; drop(k); if (state == 1) fail(pathOf(k), ": 404"); else fail(t); return; } drop(k); } else at[k] = CAME;
    if (FILE[k].bar) bar(); data(); give();
  }
  // (what the page is told it hears in mid-call: it shuts the load, or answers, after)
  // s: why it wouldn't open (0: it did)
  void opened(int k, const char* s) {
    if (over) return; busy = false; if (k == WHOLE) { if (s) { fail(s); return; } give(); return; } drop(k); if (k == PHOTO) { drop(PHOTO_FAR); at[PHOTO_FAR] = IN; }
    if (!s) at[k] = IN; else { fail(s); return; } give();
  }
};
static Loading*& loads() { static Loading* L = 0; return L; }
static Loading* loadOf(u32 num) { Loading* L = loads(); while (L && L->num != num) L = L->next; return L; }
// dir: the place's folder; photo: its detailed photograph's file at this tier; wants: the bits above, but the place's own
EX(ldOpen) u32 ldOpen(PlaceData* P, const char* dir, const char* photo, int tier, int wants) {
  InLand s; static u32 count = 0; Loading* L = (Loading*)halloc(sizeof(Loading)); memset((void*)L, 0, sizeof *L); L->P = P; L->num = ++count; L->put(L->dir, 0, 64, dir); L->put(L->photo, 0, 64, photo);
  L->tier = (u8)tier; L->wants = (u8)((wants & (Loading::WANT_NET | Loading::WANT_LAYOUT | Loading::WANT_SETBACKS | Loading::SERVED)) | (P->spot.city ? Loading::IS_CITY : 0) | (P->spot.statue ? Loading::HAS_STATUE : 0)); L->next = loads(); loads() = L; return L->num;
}
EX(ldGo) void ldGo(u32 num) { InLand s; if (Loading* L = loadOf(num)) L->begin(); }
EX(ldFile) void ldFile(u32 id, int state, u8* b, u32 n) { InLand s; Loading* L = loadOf(id / Loading::LOAD); if (L) L->file(id % Loading::LOAD, state, b, n); else hfree(b); }
EX(ldOpened) void ldOpened(u32 num, int k, const char* why) { InLand s; if (Loading* L = loadOf(num)) L->opened(k, why); }
EX(ldWhy) const char* ldWhy(u32 num) { Loading* L = loadOf(num); return L ? L->why : 0; }
// a file's bytes, for who opens it (the app: the website's page keeps those it opens, and hands over none)
EX(ldBytes) const u8* ldBytes(u32 num, int k) { Loading* L = loadOf(num); return L && k >= 0 && k < Loading::FILES ? L->b[k] : 0; }
EX(ldShut) void ldShut(u32 num) { InLand s; for (Loading** q = &loads(); *q; q = &(*q)->next) if ((*q)->num == num) { Loading* L = *q; *q = L->next; for (int k = 0; k < Loading::FILES; k++) hfree(L->b[k]); hfree(L); return; } }

// The paints by name: what each is that a stored part or a step of the build asks for (paint.h Asked), with the numbers it is asked with, and the pictures it wears. The page
// describes none of them: it has the pictures' files (src/paints.js), told here by name, how each is read and where it lies on what wears it (sheet).
#pragma once
namespace build {
// ---- the pictures: a stored file (assets/pictures/<name>.webp), (a registration's among them, reg-<text>-dark or -light), or a few texels. rep: 1 repeated across, 2 along; sx...: how often it goes in 1 of the uv's, from where
enum : i32 { S_FILE = 1, S_TEXELS, S_PAGE = 4 };
struct Sheet { i32 pic, kind, rep, srgb, fine, tint; char file[24]; double sx, sy, ox, oy; }; // (fine: how fine across, its log2; tint: a few texels' first; S_PAGE: the page's own, told by sheetTold)
static List<Sheet> SH; static const char* LETTERS = 0; static i32* WORDAT = 0; static i32 nWords = 0;
static const char* wordOf(int k) { return k >= 0 && k < nWords ? LETTERS + WORDAT[k] : ""; }
static bool alike(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static const Sheet* sheetOf(int pic) { for (int k = 0; k < SH.n; k++) if (SH.p[k].pic == pic) return SH.p + k; return 0; }
static int sheet(const Sheet& s, int channel = 0) { for (int k = 0; k < SH.n; k++) { const Sheet& q = SH.p[k]; if (PIX.p[q.pic].channel == channel && !differs(&q.kind, &s.kind, sizeof(Sheet) - 4)) return q.pic; } const int p = pictureOf(channel); Sheet& q = SH.add(); q = s; q.pic = p; return p; }
static Sheet blankSheet(int kind) { Sheet s; memset(&s, 0, sizeof s); s.kind = kind; s.sx = s.sy = 1; return s; }
static int file(const char* name, bool srgb = false, double rep = 0, int fine = 0) { Sheet s = blankSheet(S_FILE); for (int i = 0; name[i]; i++) s.file[i] = name[i]; s.srgb = srgb; s.fine = fine; if (rep) { s.rep = 3; s.sx = s.sy = rep; } return sheet(s); }
// a row of plain colours, read as they are
static int swatch(const u32* c, int n, bool srgb, int channel = 0) { Sheet s = blankSheet(S_TEXELS); s.srgb = srgb; s.tint = (i32)c[0]; const int had = PIX.n, p = sheet(s, channel); if (p < had) return p; Pic& q = PIX.p[p]; q.px = (u8*)halloc(n * 4); q.w = n; q.h = 1; q.srgb = srgb; for (int i = 0; i < n; i++) { q.px[i * 4] = (u8)(c[i] >> 16); q.px[i * 4 + 1] = (u8)(c[i] >> 8); q.px[i * 4 + 2] = (u8)c[i]; q.px[i * 4 + 3] = 255; } return p; }

// ---- what a paint is made of. Its look, as numbers: which one all alike share, which shader's, what else is known of it (built.js says them back)
enum : i32 { SAFE_DECAL = 3, SAFE_CANOPY, LOOK_RELIEF, LOOK_FINISH, LOOK_OWN = 1 << 30, K_SKIN = 8, K_LIGHT, K_DECAL, K_CANOPY, K_DECK, K_VINYL, K_CARPET_, K_RELIEF, K_FINISH, U_GRIME = 1, U_GLASS, U_KIND = 3 };
enum : i32 { POWDER, BRUSHED, FABRIC, FOAM, LEATHER_, RUBBER_, GEL, CARBON, FLOOR, F_DECK, F_LINER, F_JET }; // (a surface's finish: vehicle_low.mat VEH_FIN; the first nine a cab's, by these names)
static const char* const FINISHES[9] = {"powder", "brushed", "fabric", "foam", "leather", "rubber", "gel", "carbon", "floor"};
static void hue(double* o, double c) { if (!(c >= 0)) { o[0] = o[1] = o[2] = 1; return; } const u32 h = (u32)c; for (int k = 0; k < 3; k++) { const double x = (h >> (16 - 8 * k) & 255) / 255.0; o[k] = x < 0.04045 ? x * 0.0773993808 : fpow(x * 0.9478672986 + 0.0521327014, 2.4); } }
struct Mix : Coat { // (a paint in the making)
  Mix(double c, double m = 0, double r = 1) { *(Coat*)this = plain(); hue(this->c, c); metal = m; rough = r; }
  Mix& unlit() { type = BASIC; rough = 1; metal = 0; return *this; }
  Mix& lacquer(double k, double r) { type = PHYSICAL; cc = k; ccRough = r; return *this; }
  Mix& bright(double r, double g, double b) { c[0] = r; c[1] = g; c[2] = b; return *this; }
  Mix& clear(double o, bool writes = false) { opacity = o; f |= P_CLEAR; if (!writes) f &= ~P_WRITES; return *this; }
  Mix& sides(int s) { side = s; return *this; }
  Mix& adds() { blend = 2; return *this; }
  Mix& wears(int m, int p) { map[m] = p; return *this; }
  Mix& bumpy(double k) { bump = k; return *this; }
  Mix& laid(double u) { f |= P_OFFSET; offF = -2; offU = u; return *this; }
  Mix& glows(double h, double k = 1) { hue(glow, h); glowK = k; return *this; }
  Mix& sheens(double k, double r, double g) { type = PHYSICAL; sheen = k; sheenRough = r; for (double& v : sheenC) v = g; return *this; }
  Mix& looks(int l, int k, int w, int t) { look = l; kind = k; whose = w; trait = t; return *this; }
  Mix& relief_(int k) { relief = k; return looks(LOOK_RELIEF, K_RELIEF, RELIEF, TR_RELIEF); }
  Mix& finish(int k) { relief = k; user = 0; f &= ~P_FITTING; return looks(LOOK_FINISH, K_FINISH, RELIEF, TR_FINISH); }
  Mix& cab(int k) { user = U_KIND + k; return *this; }
  Mix& own(int which, double colour, int k, int t) { return looks(LOOK_OWN | (i32)colour << 3 | which, k, OWNLOOK, t); }
};
static Mix panelled(double c, double m, double r) { return Mix(c, m, r).looks(LOOK_SKIN, K_SKIN, SHAREDLOOK, TR_SKIN); }
static Mix decal(double c, double m, double r, double u) { return Mix(c, m, r).clear(1).laid(u); } // (draped on the skin)
static Mix capsule(double c, double r = 0.85, double m = 0, double env = 0.2) { Mix x(c, m, r); x.env = env; return x; } // (inside a closed cabin the sky's light would light every wall evenly: little of it, a faint glow of their own)

struct Args { const double* a; int n; double num(int i, double d = NAN_) const { return i < n && a[i * 2] == 1 ? a[i * 2 + 1] : d; } const char* word(int i) const { return i < n && a[i * 2] == 2 ? wordOf((int)a[i * 2 + 1]) : ""; } bool is(int i, const char* w) const { return alike(word(i), w); } bool yes(int i) const { return i < n && (a[i * 2] == 5 || a[i * 2] == 1) && a[i * 2 + 1] != 0; } int paint(int i) const { return (int)a[i * 2 + 1]; } static constexpr double NAN_ = __builtin_nan(""); };
static int grimeT() { return file("grime", false, 1); }
// the workshop's paint in its finishes: 0 gloss, 1 metal, 2 matte
static Mix enamel(double c, int finish) { return Mix(c, finish == 1 ? 0.85 : 0.15, finish == 2 ? 0.7 : 0.38).lacquer(finish ? 0.1 : 0.8, 0.15).wears(M_ROUGH, grimeT()).wears(M_BUMP, file("panels", false, 1, 3)).bumpy(1.2); }
static int brushedT() { return file("brushed", false, 1); }
static Mix canopyOf(double c) { Mix x(c, 0, 0.03); x.clear(0.16).lacquer(1, 0.02).sides(BOTH); x.env = 1.4; x.blend = 5; x.src = 201; x.dst = 205; x.user = U_GLASS; return x.looks(SAFE_CANOPY, K_CANOPY, SHAREDLOOK, TR_CANOPY); } // (premultiplied: what is mirrored in it is added whole, not faded by how clear it is)
static Mix lettered(int pic) { return decal(0xffffff, 0, 0.35, -2).wears(M_MAP, pic).looks(SAFE_DECAL, K_DECAL, SHAREDLOOK, TR_DECAL); }
// ---- each by its name: src/materials.js (M.), planeMaterials.js (PM.), the rest by their own
struct Named { const char* name; Mix (*mix)(const Args&); bool fitting; };
#define MIX [](const Args& a) -> Mix
static const u32 CAR_[1] = {0xffbe00}, BLADE_[2] = {0x222326, 0xf2c300};
static const Named NAMES[] = {
  {"M.paint", MIX { return enamel(a.num(0), a.is(1, "metal") ? 1 : a.is(1, "matte") ? 2 : 0); }},
  {"M.aluminum", MIX { return Mix(0xc9ccd1, 0.9, 0.32).wears(M_ROUGH, grimeT()); }, true}, {"M.darkMetal", MIX { return Mix(0x2b2d31, 0.7, 0.45); }, true}, {"M.steel", MIX { return Mix(0x8b9097, 1, 0.25); }, true}, {"M.chrome", MIX { return Mix(0xffffff, 1, 0.08); }, true}, {"M.rubber", MIX { return Mix(0x1a1a1a, 0, 0.9); }, true}, {"M.black", MIX { return Mix(0x111215, 0.3, 0.6); }, true},
  {"M.intake", MIX { return Mix(0x050506, 0.2, 0.9).sides(BOTH); }}, {"M.prop", MIX { return Mix(0x222326, 0.4, 0.5); }, true}, {"M.propTip", MIX { return Mix(0xf2c300, 0.2, 0.5); }, true}, {"M.burnt", MIX { return Mix(0x1c1a18, 0.4, 0.85); }}, {"M.pilot", MIX { return Mix(0xeaeaea, 0.1, 0.5); }, true}, {"M.visor", MIX { return Mix(0x332200, 0.9, 0.1); }, true},
  {"M.glass", MIX { Mix x = Mix(a.num(0, 0x9fc6e0), 0.1, 0.04).clear(0.38).lacquer(1, 0).sides(BOTH); x.env = 1.6; x.user = U_GLASS; return x; }}, {"M.propDisc", MIX { Mix x = Mix(0x222222).unlit().clear(0.12).sides(BOTH); x.f |= P_ONEPASS; return x; }},
  {"M.flame", MIX { return Mix(0).unlit().bright(3.2, 1.5, 0.5).clear(0).adds().sides(BOTH); }}, {"M.flameCore", MIX { return Mix(0).unlit().bright(1.6, 2.2, 5).clear(0).adds(); }}, {"M.light", MIX { Mix x = Mix(a.num(0)).unlit(); for (double& v : x.c) v *= 4; return x; }},
  // (the panelled skin: its picture has the seams' and rivets' height, the roughness and the wear, in the part's own metres)
  {"PM.skin", MIX { Sheet s = blankSheet(S_FILE); memcpy(s.file, "skin", 4); s.rep = 3; s.fine = 2; s.sx = s.sy = 1 / 2.4; s.ox = 0.45 / 2.4; s.oy = 0.9 / 2.4; const int t = sheet(s, 1), n = (int)a.num(1, 0); Mix x = panelled(a.num(0), 0, 0.42).lacquer(0.85, 0.1).wears(M_BUMP, t).wears(M_ROUGH, t).wears(M_AO, t).bumpy(2.2); if (n) { char w[12] = "windows-"; int k = 8; if (n > 9) w[k++] = (char)('0' + n / 10 % 10); w[k] = (char)('0' + n % 10); x.map[M_MAP] = file(w, true, 0, 2); } return x; }},
  // (a car's: no panels, no rivets: its shut lines are modelled)
  {"PM.carPaint", MIX { const bool satin = a.is(1, "satin"); const int t = swatch(CAR_, 1, false, 1); Mix x = panelled(a.num(0), satin ? 0 : 0.1, satin ? 0.52 : 0.38).lacquer(satin ? 0.2 : 1, satin ? 0.45 : 0.05).wears(M_BUMP, t).wears(M_ROUGH, t).wears(M_AO, t).bumpy(0); x.sheen = satin ? 0.3 : 0; x.sheenRough = 0.6; x.grime = 0.75; x.user = U_GRIME; return x; }},
  {"PM.canopy", MIX { return canopyOf(a.num(0, 0x2c3c4a)); }}, {"PM.windscreen", MIX { Mix x = Mix(0x0c1218, 0.2, 0.06).lacquer(1, 0.03); x.env = 1.5; return x; }}, {"PM.tyre", MIX { const int t = file("tyre"); return Mix(0x1b1b1c, 0, 0.92).wears(M_ROUGH, t).wears(M_BUMP, t).bumpy(2); }}, {"PM.seat", MIX { return Mix(0x24262a, 0, 0.85); }, true},
  {"PM.reg", MIX { double c[3]; hue(c, a.num(1)); const bool dark = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.35; char w[20] = "reg-"; int k = 4; for (const char* q = wordOf((i32)a.a[1]); *q && k < 12;) w[k++] = *q++; for (const char* q = dark ? "-dark" : "-light"; *q;) w[k++] = *q++; return lettered(file(w, true, 0, 2)); }}, {"PM.roundel", MIX { return lettered(file("roundel", true, 0, 2)); }}, // (letters dark on a light paint, light on a dark one)
  {"PM.light", MIX { return Mix(0xffffff).unlit().clear(1, true).own(4, 0, K_LIGHT, TR_NAV); }}, // (every lamp of a plane's: which is in its uv)
  {"PM.metal", MIX { static const double K[5][3] = {{0xb9bdc3, 0.9, 0.38}, {0xd8dbe0, 1, 0.12}, {0x5a4a3e, 0.85, 0.42}, {0x7d828a, 0.9, 0.45}, {0x9c8c4e, 0.75, 0.35}}; const int k = a.is(0, "polished") ? 1 : a.is(0, "hot") ? 2 : a.is(0, "titanium") ? 3 : a.is(0, "anodised") ? 4 : 0; return Mix(K[k][0], K[k][1], K[k][2]).wears(M_ROUGH, brushedT()); }, true},
  {"PM.blade", MIX { return Mix(0xffffff, 0.35, 0.5).wears(M_MAP, swatch(BLADE_, 2, true)); }}, {"PM.duct", MIX { const bool hot = a.is(1, "hot"); Mix x = Mix(a.num(0, 0x8e9399), hot ? 0.85 : 0.55, hot ? 0.42 : 0.6).sides(BOTH); if (hot) x.map[M_ROUGH] = brushedT(); return x; }}, {"PM.exhaust", MIX { return Mix(0x0d0c0b, 0, 1); }, true},
  {"PM.dial", MIX { return Mix(0xffffff).unlit().wears(M_MAP, file("dial", true)); }}, {"PM.soot", MIX { return decal(0x15120f, 0, 1, -4).wears(M_ALPHA, file("soot")); }}, {"PM.walkway", MIX { return decal(0xffffff, 0, 0.9, -4).wears(M_MAP, file("walkway", true, 0, 2)); }}, {"PM.bay", MIX { Mix x = decal(0x0b0c0d, 0, 1, -4); x.f &= ~P_CLEAR; return x; }},
  {"PM.wear", MIX { Sheet s = blankSheet(S_FILE); memcpy(s.file, "wear", 4); s.rep = 1; return decal(0xb4b8be, 0.85, 0.35, -4).wears(M_ALPHA, sheet(s)); }}, {"PM.formation", MIX { return Mix(0).unlit().bright(0.32, 0.5, 0.26); }},
  // src/partMaterials.js
  {"car.knobby", MIX { return Mix(0x1c1c1e, 0, 0.93); }}, {"car.rimPaint", MIX { return Mix(a.num(0), 0.75, 0.28).lacquer(0.6, 0.1); }}, {"car.cabinLining", MIX { return Mix(a.num(0), a.num(1), a.num(2)).sides(BACK); }}, {"car.tubePaint", MIX { return Mix(a.num(0), 0.35, 0.32).lacquer(0.8, 0.12); }}, {"car.heliShell", MIX { return Mix(0x6a6e76, 0.05, 0.45).cab(GEL); }},
  {"boat.gel", MIX { return Mix(a.num(0), 0, 0.32).lacquer(0.9, 0.08); }}, {"boat.nonSkid", MIX { return Mix(a.num(0), 0, 0.82).own(1, a.num(0), K_DECK, TR_RELIEF | 5 * 256); }}, {"boat.vinyl", MIX { return Mix(a.num(0), 0, 0.42).sheens(0.5, 0.5, 0.4).lacquer(0.35, 0.35).own(2, a.num(0), K_VINYL, TR_RELIEF | 6 * 256); }}, {"boat.carpet", MIX { return Mix(0x3b3e43, 0, 0.96).own(3, 0, K_CARPET_, TR_RELIEF | 7 * 256); }},
  {"boat.bronze", MIX { return Mix(0xb08a4a, 1, 0.3); }}, {"boat.brass", MIX { return Mix(0xc8a050, 1, 0.25); }}, {"boat.floorMat", MIX { return Mix(0x1b1c1e, 0, 0.9).cab(RUBBER_); }},
  {"bike.rubber", MIX { return Mix(0x1b1b1d, 0, 0.92); }}, {"bike.plastic", MIX { return Mix(a.num(0), 0, 0.55); }}, {"bike.framePaint", MIX { return Mix(a.num(0), 0.35, 0.3).lacquer(0.8, 0.12); }}, {"bike.anod", MIX { return Mix(a.num(0), 0.85, 0.28); }}, {"bike.gold", MIX { return Mix(0xc8962a, 1, 0.22); }}, {"bike.seatMat", MIX { return Mix(0x17181a, 0, 0.78); }}, {"bike.glass", MIX { return Mix(0x3a4652, 0, 0.04).clear(0.35).lacquer(1, 0).sides(BOTH); }},
  {"detail.mirrorMat", MIX { return Mix(0xf4f6f8, 1, 0.06).sides(BOTH); }}, {"detail.leatherMat", MIX { return Mix(a.num(0, 0x4a2e1c), 0, 0.62); }}, {"detail.landLensMat", MIX { return canopyOf(0x8fa4b4).sides(FRONT); }}, {"detail.navLensMat", MIX { return Mix(0xffffff, 0, 0.1).glows(0xffffff, 0.9).clear(0.86); }}, {"detail.flightDeckGlass", MIX { Mix x = canopyOf(0x1c2a36); x.opacity = 0.45; x.env = 0.55; hue(x.c, 0x0f171e); return x; }},
  {"capsule.padMat", MIX { return capsule(0xaeb3ba).wears(M_MAP, file("capsule-quilt", true, 4, 2)).glows(0x15171a).sides(BACK); }}, {"capsule.wallMat", MIX { return capsule(0x8c929a).glows(0x111215); }}, {"capsule.ribMat", MIX { return capsule(0x4a4f57, 0.55, 0.4); }}, {"capsule.floorMat", MIX { return capsule(0x3a3e45, 0.9); }}, {"capsule.panelMat", MIX { return capsule(0x2b2f36, 0.6, 0.2, 0.4).glows(0x0a0b0d); }}, {"capsule.seatMat", MIX { return capsule(0x3b4450, 0.9).glows(0x0b0d10); }},
  {"capsule.screenMat", MIX { char n[16] = "capsule-screen0"; n[14] = (char)('0' + (int)a.num(0, 0)); return Mix(0, 0, 0.25).glows(0xffffff, 1.1).wears(M_GLOW, file(n, true)); }}, {"capsule.knobMat", MIX { return Mix(a.num(0), 0, 0.4).glows(a.num(0), 0.35); }}, {"capsule.glassIn", MIX { return Mix(0xcfe6ff, 0, 0.05).clear(0.12).lacquer(0, 0); }}, {"capsule.liner", MIX { return Mix(0x2c2f34, 0, 0.9).sides(BACK); }},
  {"roadcar.glass", MIX { Mix x = canopyOf(0x1c2a36).sides(FRONT); x.opacity = 0.5; x.env = 0.55; hue(x.c, 0x0f171e); return x; }}, // (tinted from outside; whoever drives sees out through it clear)
  {"roadcar.body", MIX { char w[32] = "car-"; int k = 4; for (const char* q = a.word(1); *q && k < 20;) w[k++] = *q++; w[k++] = '-'; const int n = k; for (const char* q = "data"; *q;) w[k++] = *q++; const int how = file(w, false, 0, 2); const u32 c = (u32)a.num(0); for (int i = 0; i < 6; i++) { const u32 d = c >> (20 - i * 4) & 15; w[n + i] = (char)(d < 10 ? '0' + d : 'a' + d - 10); } return Mix(0xffffff, 1, 1).wears(M_MAP, file(w, true, 0, 2)).wears(M_ROUGH, how).wears(M_METAL, how); }}, // (a street car's outside, in its own colour: src/roadCar.js)
  {"made.paint", MIX { Mix x = Mix(a.num(0), a.num(1), a.num(2)).sides(a.yes(4) ? BOTH : FRONT); if (a.num(3) < 1) x.clear(a.num(3)); return x; }}, // (a part's made in a 3D tool: tools/models/made.mjs)
  // src/cabKit.js
  {"cab.atlasMat", MIX { const int t = file("cab", true, 0, 2); return Mix(0xffffff, 0, 0.35).wears(M_MAP, t).wears(M_GLOW, t).glows(0xffffff, 0.55); }}, {"cab.blackM", MIX { return Mix(0x141518, 0.2, 0.55).cab(POWDER); }}, {"cab.satinBlack", MIX { return Mix(0x2a2c30, 0.1, 0.62).cab(POWDER); }}, {"cab.sheetAlu", MIX { return Mix(a.num(0, 0x9aa0a8), 0.85, 0.42).wears(M_ROUGH, file("cab-brushed", false, 1)).cab(BRUSHED); }},
  {"cab.carbon", MIX { return Mix(0x2a2c30, 0.2, 0.38).lacquer(0.9, 0.12).wears(M_MAP, file("cab-carbon", true, 6)).cab(CARBON); }}, {"cab.suede", MIX { return Mix(a.num(0, 0x202124), 0, 0.95).sheens(0.6, 0.7, 0.25).cab(FABRIC); }}, {"cab.webbing", MIX { return Mix(a.num(0), 0, 0.8).cab(FABRIC); }}, {"cab.foam", MIX { return Mix(a.num(0, 0x1a1b1d), 0, 0.98).cab(FOAM); }},
  {"cab.treadPlate", MIX { return Mix(0xb4b9c0, 0.9, 0.35).wears(M_BUMP, file("cab-tread", false, 30)).bumpy(3).wears(M_ROUGH, file("cab-brushed", false, 1)).cab(FLOOR); }}, {"cab.stitchM", MIX { return Mix(0xb8bcc2, 0, 0.8); }}, {"cab.leather", MIX { return Mix(a.num(0, 0x8d9096), 0, 0.55).sheens(0.4, 0.5, 0.35).lacquer(0.15, 0.4).cab(LEATHER_); }},
  {"cab.screenGlass", MIX { Mix x = Mix(0x0a0c0e, 0, 0.05).clear(0.14).lacquer(1, 0.03); x.env = 1.4; return x; }}, {"cab.screwM", MIX { return Mix(0x9a9fa6, 1, 0.35); }}, {"cab.seamM", MIX { return Mix(0x08090a, 0, 0.9); }},
  {"cab.finish", MIX { Mix x(0); *(Coat*)&x = coat(a.paint(0)); int k = 0; while (k < 8 && !a.is(1, FINISHES[k])) k++; return x.finish(k); }}, // (another's, with a cab's surface)
  // the cockpits' (jetCockpit.js, bubbleCockpit.js, partDetail.js), a landing leg's (gearK.js)
  {"jet.panelMat", MIX { return Mix(0xffffff, 0.1, 1).wears(M_MAP, file("jet-colour", true, 0, 2)).wears(M_GLOW, file("jet-glow", true, 0, 2)).wears(M_ROUGH, file("jet-rough", false, 0, 2)).glows(0xffffff, 0.9).finish(F_JET); }}, {"jet.combinerMat", MIX { Mix x = Mix(0x3a4422).unlit().clear(0.06).sides(BOTH); x.f &= ~P_FOG; return x; }},
  {"bubble.leather", MIX { return Mix(0x7d5234, 0, 0.55).relief_(0); }}, {"bubble.interior", MIX { return Mix(0x34373c, 0.05, 0.62).relief_(1); }}, {"bubble.coaming", MIX { return Mix(0x18191b, 0, 0.95).relief_(2); }}, {"bubble.carpet", MIX { return Mix(0x3a3c40, 0, 0.97).relief_(3); }}, {"bubble.atlas", MIX { return Mix(0xffffff, 0.1, 1).wears(M_MAP, file("bubble-colour", true, 0, 2)).wears(M_GLOW, file("bubble-glow", true, 0, 2)).wears(M_ROUGH, file("bubble-rough", false, 0, 2)).glows(0xffffff, 0.75); }},
  {"detail.fdMat", MIX { Sheet s = blankSheet(S_FILE); memcpy(s.file, "deck-glow", 9); s.srgb = 1; s.fine = 2; s.sx = 2; return Mix(0xffffff, 0, 1).wears(M_MAP, file("deck-colour", true, 0, 2)).wears(M_GLOW, sheet(s)).wears(M_ROUGH, file("deck-rough", false, 0, 2)).glows(0xffffff, 0.95).finish(F_DECK); }}, // (its glow covers the left half only)
  {"detail.fdGlassMat", MIX { Mix x = Mix(0, 0, 0.06).clear(1).adds(); x.env = 1.8; return x; }}, {"detail.fdLinerMat", MIX { return Mix(0x6d757c, 0, 0.86).sides(BACK).finish(F_LINER); }}, {"corner.linkPaint", MIX { return Mix(0x26272b, 0.35, 0.32).lacquer(0.8, 0.12); }}, {"corner.housing", MIX { return Mix(0x3a3d42, 0.6, 0.42); }},
};
#undef MIX
static const int NNAMES = sizeof NAMES / sizeof *NAMES; static i32* NAMEOF[3] = {0, 0, 0}; // (a shop's names by the words' numbers: which of NAMES, + 1)
static int nameFor(int shop, int word) { static const char* const FRONT_[3] = {"M.", "PM.", ""}; const char* w = wordOf(word); for (int k = 0; k < NNAMES; k++) { const char *n = NAMES[k].name, *f = FRONT_[shop]; while (*f && *f == *n) f++, n++; if (!*f && alike(n, w)) return k; } return -1; }
static int byName(const char* n) { for (int k = 0; k < NNAMES; k++) if (alike(NAMES[k].name, n)) return k; return -1; }
// the paint asked for, described. What isn't known by its name is left untold, and that is an error (src/paints.js)
static bool described(int k) {
  static const struct { const char* name; const char* with; } KITS[30] = {{"PM.skin"}, {"PM.carPaint"}, {"M.paint", "gloss"}, {"M.paint", "matte"}, {"M.steel"}, {"M.darkMetal"}, {"M.aluminum"}, {"M.chrome"}, {"M.rubber"}, {"M.black"}, {"M.propTip"}, {"PM.metal", "brushed"}, {"PM.metal", "anodised"}, {"PM.seat"}, {"PM.duct"}, {"PM.bay"}, {"PM.wear"}, {"PM.walkway"}, {"PM.soot"}, {"PM.exhaust"}, {"PM.windscreen"}, {"PM.formation"}, {"PM.light"}, {"PM.tyre"}, {"M.intake"}, {"corner.housing"}, {"corner.linkPaint"}, {"detail.leatherMat"}, {"bubble.leather"}, {"bubble.carpet"}}; // (tags.h KIT_*)
  const Asked q = AK.p[k]; int n; Args a = {q.args, q.nargs}; double w[4]; if (q.shop == 3) { const auto& e = KITS[q.name]; n = byName(e.name); if (e.with) { int i = nWords; while (i-- > 0 && !alike(wordOf(i), e.with)) {} const bool metal = q.name == KIT_BRUSHED || q.name == KIT_ANODISED; w[0] = metal ? 2 : a.n ? a.a[0] : 0; w[1] = metal ? i : a.n ? a.a[1] : 0; w[2] = 2; w[3] = i; a = {w, metal ? 1 : 2}; } }
  else n = nameFor(q.shop, q.name); if (n < 0) return false;
  const Mix m = NAMES[n].mix(a); Coat& o = C.p[k]; const i32 b = o.base; o = m; o.base = b; o.told = 1; bool flat = false, all = o.type != BASIC; static const i32 T[3] = {M_MAP, M_ROUGH, M_METAL}; for (const i32 t : T) if (o.map[t]) { if (PIX.p[o.map[t]].px) flat = true; else all = false; } if (flat && all) o.f |= P_PALETTE; // (a few texels read as they are, where every triangle reads one)
  if (NAMES[n].fitting) { o.f |= P_FITTING; if (!fittingOf(k)) { Fitting& f = FITS.add(); f.paint = k; memcpy(f.v, o.c, 24); f.v[3] = o.rough; f.v[4] = o.metal; } } return true;
}
}
// every name in the parts' file, one after another, each to its nought (the shop's to keep)
EX(shopWords) void shopWords(const char* w, int n) { using namespace build; LETTERS = w; nWords = n; WORDAT = (i32*)halloc(n * 4 + 4); WORDAT[0] = 0; for (int at = 0, k = 0; k < n; at++) if (!w[at]) WORDAT[++k] = at + 1; }
// the pictures there are, and what one is (none: 0)
EX(picturesMade) int picturesMade() { return PIX.n; }
EX(pictureSheet) const build::Sheet* pictureSheet(int k) { return build::sheetOf(k); }
EX(pictureTexels) const build::Pic* pictureTexels(int k) { return PIX.p + k; }

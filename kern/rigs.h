// The helicopter that shuttles between town and airport and the plane in the circuit, as they are drawn (things.h rig): stored finished (assets/traffic/rigs.bin.gz, tools/traffic/rigs.mjs),
// each its pieces near and far, what each wears and where it is on it, and its lamps. How they fly: movers.h, which is told here what pieces a rig has.
#pragma once
#include "roam.h"
namespace game {
namespace rigs {
// the file's records: `at`, `px` and a list's first number are so many bytes from its start
struct Head { u32 magic; i32 bytes, nPic, pics, nCoat, coats, nScheme, schemes, nRig, rigs; };
struct Picture { i32 px, w, h, channel, neutral, srgb; u32 how; i32 flip, up, pad; char name[24]; double m[9]; }; // (px: a few texels, or 0: the file called so; how it is read, its rows, where it lies: build/album.h Lies; up: its first row is the lowest)
struct Paint { double d[24]; i32 w[20], did, mask, relief, scheme; }; // (build/coat.h Coat: its pictures by their place here, from 1)
struct Scheme { i32 n, at, art, pad; };
struct Rigged { i32 n, at, nLamp, lamps, hues, pad; double dist, phase, front; }; // (dist: from where its far form is drawn; front: how far forward it goes)
struct Bulb { double mode, part, at[3], dir[3], size, power, phase, pad[2]; };
struct Bit { i32 skin, coat, when, axis, spin, nv, ni, wide, ix, list[painting::NA][4], pad[11]; double A[12], B[12], err; float row[36], box[6], at[16]; }; // (skin -1: a vehicle's, by its paint; row: a plain one's numbers; A, B: movers.h Piece34)
static_assert(sizeof(Picture) == 136 && sizeof(Paint) == 288 && sizeof(Scheme) == 16 && sizeof(Rigged) == 48 && sizeof(Bulb) == 104 && sizeof(Bit) == 688, "as tools/traffic/rigs.mjs writes them");
static const u32 MAGIC = 0x31474952; static const u8* FILE = 0; // (the session's, as the cars' models are)
template <class T> static const T* at(i32 b) { return (const T*)(FILE + b); }
static const Head& head() { return *at<Head>(0); }
static const Rigged& rigOf(int k) { return at<Rigged>(head().rigs)[k]; }
static bool kept(const u8*& as, const u8* f, u32 n) { if (n < sizeof(Head) || ((const Head*)f)->magic != MAGIC || (u32)((const Head*)f)->bytes != n) return false; AtHome h; u8* q = (u8*)halloc(n); memcpy(q, f, n); hfree((void*)as); as = q; return true; }
static bool opened(const u8* f, u32 n) { return kept(FILE, f, n); }
// which of the Stage's pictures is called so
static int named(const char* s) { for (int k = 0; k < pic::COUNT; k++) { const char* f = PICT[k].file; if (!f) continue; int i = 0; const char* P = "pictures/"; while (P[i] && f[i] == P[i]) i++; if (P[i]) continue; f += i; i = 0; while (s[i] && f[i] == s[i]) i++; if (!s[i] && f[i] == '.') return k; } return -1; }
// a number of the module's for a picture (build/coats.h knows them by it), none a layer has already: any alike will do, as a layer has its own pictures by them
static int numbered(const Picture& p, const i32* had, int n) {
  for (int k = 1; k < PIX.n; k++) { const build::Pic& q = PIX.p[k]; if (q.channel != p.channel || q.neutral != p.neutral || !q.px != !p.px || (p.px && (q.w != p.w || q.h != p.h || q.flip != p.up || q.srgb != p.srgb || differ(q.px, FILE + p.px, p.w * p.h)))) continue; bool taken = false; for (int i = 0; i < n; i++) taken |= had[i] == k; if (!taken) return k; }
  AtHome h; /* (the table of them is the session's: grown in a World's place it would go with it) */ const int k = build::pictureOf(p.channel, p.neutral); build::Pic& q = PIX.p[k]; if (p.px) { q.px = (u8*)halloc(p.w * p.h * 4); memcpy(q.px, FILE + p.px, p.w * p.h * 4); q.w = p.w; q.h = p.h; q.flip = p.up; q.srgb = p.srgb; } return k;
}
// the pictures rig k wears, the Stage's numbers -> how many
static int pictures(int k, int* o, const int* had = 0, int nHad = 0) { // (had: those there already)
  if (!FILE) return 0; int n = 0; const Head& H = head(); const Bit* B = at<Bit>(rigOf(k).at); const auto want = [&](int i) { if (!i) return; const Picture& p = at<Picture>(H.pics)[i - 1]; const int s = p.px ? -1 : named(p.name); for (int q = 0; q < n; q++) if (o[q] == s) return; for (int q = 0; q < nHad; q++) if (had[q] == s) return; if (s >= 0) o[n++] = s; };
  for (int i = 0; i < rigOf(k).n; i++) if (B[i].skin < 0) { const Paint& c = at<Paint>(H.coats)[B[i].coat]; for (int q = 0; q < build::MAPS; q++) want(c.w[6 + q]); if (c.scheme >= 0) want(at<Scheme>(H.schemes)[c.scheme].art); } return n;
}
// the file's paints and pictures as a layer has them, each made the first time it is worn
struct Dresser {
  Roam& T; const Paint* C; const Picture* P; const Scheme* S; i32 *num, *had, *coat, *scheme; int nh = 0;
  Dresser(Roam& t) : T(t) {
    const Head& H = head(); C = at<Paint>(H.coats); P = at<Picture>(H.pics); S = at<Scheme>(H.schemes); num = azero<i32>(H.nPic + 1); had = anew<i32>(H.nPic + 1); coat = anew<i32>(H.nCoat + 1); scheme = anew<i32>(H.nScheme + 1); for (int i = 0; i < H.nCoat; i++) coat[i] = -1; for (int i = 0; i < H.nScheme; i++) scheme[i] = -1; if (!T.white) T.blanks(); T.own = (const float*)FILE; if (!build::LINEAR) { double* q = anew<double>(256); for (u32 i = 0; i < 256; i++) q[i] = geom::linear(i); linearGiven(q); } /* (the page tells it only once it has a vehicle's paint of its own to draw) */
  }
  i32 picture(int i) { // (from 1)
    if (!i || num[i]) return num[i]; const Picture& p = P[i - 1]; const int q = numbered(p, had, nh); had[nh++] = num[i] = q; u32 id; if (p.px) { id = T.texture(p.w, p.h, p.srgb ? SRGBA8 : RGBA8); T.texels(id, p.w, p.h, FILE + p.px, (u32)(p.w * p.h) * 4); } else { const int s = named(p.name); id = s < 0 ? T.zero : T.S->pic(s); } T.picture(q, id, p.how, p.flip, p.neutral, p.m); return q; }
  int painted(int i) {
    if (coat[i] >= 0) return coat[i]; const Paint& q = C[i]; build::Coat c; memset(&c, 0, sizeof c); memcpy(&c, q.d, sizeof q.d); memcpy(&c.type, q.w, 20 * 4); for (i32& p : c.map) p = picture(p); c.did = q.did; c.mask = q.mask; if (q.relief >= 0) c.relief = q.relief; c.livery = -1;
    if (q.scheme >= 0) { i32& s = scheme[q.scheme]; if (s < 0) { const Scheme& a = S[q.scheme]; build::Livery L = {}; L.n = a.n; L.lay = (float*)halloc(a.n * 96 + 16); memcpy(L.lay, FILE + a.at, a.n * 96); L.data = T.texture(6, a.n, RGBA32F); T.texels(L.data, 6, a.n, FILE + a.at, (u32)a.n * 96); L.pic = picture(a.art); L.flip = a.art ? P[a.art - 1].flip : 0; T.schemes.push(L); s = T.schemes.n - 1; } c.livery = s; }
    T.coats.push(c); return coat[i] = T.coats.n - 1; }
};
static void open(Roam& T, Movers& m, int k) {
  Dresser D(T); const Rigged& R = rigOf(k); const Bit* B = at<Bit>(R.at);
  for (int i = 0; i < R.n; i++) {
    const Bit& b = B[i]; const void* ix = b.ix ? FILE + b.ix : 0; const auto list = [&](int q) { return b.list[q][0] ? (const void*)(FILE + b.list[q][0]) : 0; }; Box box; memcpy(&box, b.box, 24); int item;
    if (b.skin < 0) {
      painting::Attr A[painting::NA] = {}; for (int q = 0; q < painting::NA; q++) if (list(q)) A[q] = {list(q), b.list[q][1], b.list[q][2], b.list[q][3]}; const painting::Range r = {0, 0, b.nv, 0, b.ni ? b.ni : b.nv}; double M[16]; for (int e = 0; e < 16; e++) M[e] = b.at[e]; item = T.vehicle(D.painted(b.coat), A, ix, b.wide, &r, 1, M, 0, &box, b.err, true, b.at);
    } else {
      const Lists L = {b.nv, (const float*)list(painting::POS), b.skin == SK_BLD ? 0 : (const float*)list(painting::NOR), (const float*)list(painting::UV), b.skin == SK_BLD ? 0 : (const float*)list(painting::COL), ix, b.ni, b.wide, box}; int s;
      if (b.skin == SK_BLD) { s = roam::wear(T, roam::TOP_WALLS); item = T.building(s, L, (const i8*)list(painting::NOR), (const u8*)list(painting::COL), (const u8*)list(painting::RM), (const u8*)list(painting::MASK), b.at); }
      else { int same = 0; while (B[same].skin != b.skin || differ(B[same].row, b.row, 36)) same++; s = roam::wearOwn(T, b.skin, B[same].row); item = T.single(s, L, b.at, false); }
    }
    T.items.p[item].form = b.when;
  }
  const Bulb* l = at<Bulb>(R.lamps); const double* hue = at<double>(R.hues); const int n = R.nLamp; float *pos = anew<float>(n * 3 + 1), *col = azero<float>(n * 4 + 1), *lam = azero<float>(n * 8 + 1);
  for (int i = 0; i < n; i++) { for (int e = 0; e < 3; e++) { pos[i * 3 + e] = (float)l[i].at[e]; col[i * 4 + e] = (float)hue[i * 3 + e]; lam[i * 8 + 4 + e] = (float)l[i].dir[e]; } lam[i * 8] = (float)l[i].mode; lam[i * 8 + 1] = (float)l[i].size; lam[i * 8 + 2] = (float)l[i].power; lam[i * 8 + 3] = (float)(l[i].phase + R.phase); } T.strung(n, pos, col, lam);
  { Rig& r = m.R[k]; r.n = 0; r.dist = R.dist; for (int i = 0; i <= R.n && i < PIECES; i++) { Piece34& p = r.P[r.n++]; if (i < R.n) { const Bit& b = B[i]; memcpy(&p.A, b.A, 96); memcpy(&p.B, b.B, 96); p.axis = b.axis; p.spin = b.spin; p.when = b.when; } else { static const double ONE_[12] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0}; memcpy(&p.A, ONE_, 96); memcpy(&p.B, ONE_, 96); p.axis = -1; p.spin = 0; p.when = NEAR_ | FAR_; } } } // (the last: its lamps)
}
}
}
// the file, unpacked -> whether it is one; a rig's lamps: how many, its flashing's start, how far forward it goes, then 13 numbers each (Bulb) and their colours, 3 each
EX(rigsNew) int rigsNew(const u8* file, u32 n) { return game::rigs::opened(file, n); }
EX(rigsLamps) const double* rigsLamps(int k) { using namespace game; using namespace rigs; if (!FILE) return 0; const Rigged& R = rigOf(k); double* o = anew<double>(3 + R.nLamp * 16); o[0] = R.nLamp; o[1] = R.phase; o[2] = R.front; memcpy(o + 3, FILE + R.lamps, R.nLamp * 104); memcpy(o + 3 + R.nLamp * 13, FILE + R.hues, R.nLamp * 24); return o; }

// What stands about in the hangar (things.h draws it): scanned things, each a shape or a few, stored (assets/hangar/props.bin.gz: tools/hangar/props.mjs) with what it wears, where every one
// of it stands, and at Low its corners fewer. Its pictures come a size at a time, the page's to decode and put in the textures made for them here (src/roomProps.js).
#pragma once
#include "roam.h"
#include "plait.h"
namespace game {
namespace props {
struct Head { u32 magic; i32 bytes, nPiece, pieces, nPic, pics; };
struct Piece { i32 nv, pos, nor, uv, wide, ni, ix, few, fewIx, n, at, base, rough, glass; float col[4], metal, dull, reach; }; // (pos, nor: whole numbers of 32767 parts; uv: numbers, or (wide 2) of 65535 parts; few, fewIx: Low's corners, 0: the same; n, at: where they stand; its pictures)
struct Pic { i32 srgb, w[2], h[2]; }; // (as it is small, and big)
static const u32 MAGIC = 0x504f5250; static const u8* FILE = 0; // (the session's)
static bool opened(const u8* f, u32 n) { if (n < sizeof(Head) || ((const Head*)f)->magic != MAGIC || (u32)((const Head*)f)->bytes != n) return false; AtHome h; u8* q = (u8*)halloc(n); memcpy(q, f, n); hfree((void*)FILE); FILE = q; return true; }
static float* parts(i32 at, int n, double of, bool sign) { u16* w = anew<u16>(n + 1); plaitOut(FILE + at, n, 2, sign, (u8*)w); float* o = anew<float>(n + 1); for (int i = 0; i < n; i++) o[i] = (float)(sign ? hi((double)(i16)w[i] / of, -1.0) : w[i] / of); return o; }
// big: with the bigger pictures; few: as Low has them
static void open(Roam& T, bool big, bool few) {
  const Head& H = *(const Head*)FILE; const Piece* P = (const Piece*)(FILE + H.pieces); const Pic* Q = (const Pic*)(FILE + H.pics); T.ownWords = WORDS; float* R = (float*)halloc((1 + H.nPiece * WORDS + H.nPic) * 4); memset(R, 0, (1 + H.nPiece * WORDS) * 4); T.own = R; u32* tex = (u32*)R + 1 + H.nPiece * WORDS;
  for (int k = 0; k < H.nPic; k++) { const int w = Q[k].w[big], h = Q[k].h[big]; tex[k] = T.texture(w, h, Q[k].srgb ? SRGBA8 : RGBA8, Kit::levels(w > h ? w : h), 2); }
  for (int i = 0; i < H.nPiece; i++) {
    const Piece& p = P[i]; float* q = R + 1 + i * WORDS; memcpy(q, p.col, 16); q[8] = p.dull; q[9] = p.metal; q[12] = q[13] = q[20] = q[24] = q[25] = 1; q[21] = p.base >= 0; q[22] = p.rough >= 0; q[STATE + 1] = !p.glass; q[STATE + 2] = 1;
    if (p.base >= 0) stood::picture(q, 0, tex[p.base], MIPS | REPEAT); if (p.rough >= 0) stood::picture(q, 1, tex[p.rough], MIPS | REPEAT);
    float* uv = p.wide == 2 ? parts(p.uv, p.nv * 2, 65535, false) : anew<float>(p.nv * 2 + 4); if (p.wide != 2) plaitOut(FILE + p.uv, p.nv * 2, 4, 0, (u8*)uv); const float* pos = parts(p.pos, p.nv * 3, 32767, true); const bool less = few && p.few; const int ni = less ? p.few : p.ni; u16* ix = anew<u16>(ni + 1); plaitOut(FILE + (less ? p.fewIx : p.ix), ni, 2, 1, (u8*)ix);
    double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int k = 0; k < p.nv * 3; k++) { b[k % 3] = lo(b[k % 3], pos[k]); b[k % 3 + 3] = hi(b[k % 3 + 3], pos[k]); } Box B; for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2 + 1e-3); }
    const int s = roam::wearOwn(T, p.glass ? SK_BLEND : SK_STD, q), item = T.many(s, T.plainMesh({p.nv, pos, parts(p.nor, p.nv * 3, 32767, true), uv, 0, ix, ni, 2, B}), 0, 0xffffffffu, p.reach); T.stands(item, p.n, (const float*)(FILE + p.at), p.glass ? 2 : 0);
  } /* (nothing of it given back here: the records say where it lies, and are sent after) */
}
}
}
// the file, unpacked -> whether it is one; the textures its pictures go in, in their order
EX(propsNew) int propsNew(const u8* file, u32 n) { return game::props::opened(file, n); }
EX(propsPics) const u32* propsPics(const game::Roam* T) { return (const u32*)T->own + 1 + ((const game::props::Head*)game::props::FILE)->nPiece * game::WORDS; }

// The pictures of a layer that vehicles wear, one texture each however many wear it (kern/build/shop.h says how each is read and lies). Its few texels are put in here; a file's, letters and a
// panel's screens the page puts into the texture it is given (src/gfx/layers/vehicleShow.js Album). One nothing wears goes at the next sweep: another vehicle has often taken it up by then.
#pragma once
#include "pen.h"
namespace build {
struct Lies { u32 how; i32 flip, srgb, mips; double m[9]; }; // (how it is read; its rows the other way up; its smaller levels too; where it lies on what wears it, its rows as the renderer has them)
struct PagePic { i32 pic; Lies l; }; static List<PagePic> PAGE_PICS; // (the page's own pictures: a panel's screens, what a stand wears)
static Lies liesOf(int pic) {
  using namespace game; for (int k = 0; k < PAGE_PICS.n; k++) if (PAGE_PICS.p[k].pic == pic) return PAGE_PICS.p[k].l; Lies l; memset(&l, 0, sizeof l); l.m[0] = l.m[4] = l.m[8] = 1; const Sheet* s = sheetOf(pic); if (!s) return l; l.srgb = s->srgb; if (s->kind == S_TEXELS) return l; // (NEAREST)
  l.how = MIPS | (u32)(s->rep & 1) << 4 | (u32)(s->rep >> 1 & 1) << 6 | aniso(s->fine ? 1 : 0); l.flip = l.mips = 1; l.m[0] = s->sx; l.m[4] = -s->sy; l.m[6] = s->ox; l.m[7] = 1 - s->oy; return l;
}
#ifdef __wasm__
enum : u32 { OF_PAGE = 2 }; // (skygfx.h SG_TU_WEB_UPLOAD: a page's image goes straight into the texture)
#else
enum : u32 { OF_PAGE = 0 }; // (no page: its texels are sent, as any others; the renderer knows the other only in a browser)
#endif
struct Album : game::Kit {
  struct Held { i32 pic, uses; u32 id; }; List<Held> H; u32 none; i32 here;
  void now() { if (here == PEN.age + 1) return; here = PEN.age + 1; if (!live()) { for (auto& r : has) r.n = 0; vis.n = 0; age = PEN.age; } H.n = 0; none = 0; } // (another renderer: nothing of it is there)
  u32 dark() { now(); if (!none) { none = texture(1, 1, game::RGBA32F); float* z = azero<float>(4); texels(none, 1, 1, z, 16); } return none; }
  Held* at(int pic) { now(); for (int k = 0; k < H.n; k++) if (H.p[k].pic == pic) return H.p + k; return 0; }
  // room for one, w by h (0: it is there)
  u32 room(int pic, int w, int h) { if (at(pic)) return 0; const Lies l = liesOf(pic); Held& e = H.add(); e.pic = pic; const u8* px = PIX.p[pic].px; return e.id = texture(w, h, l.srgb ? game::SRGBA8 : game::RGBA8, l.mips ? levels(w > h ? w : h) : 1, px || !l.flip ? 0 : OF_PAGE); }
  Held* worn(int pic) { Held* e = at(pic); const Pic& p = PIX.p[pic]; if (!e && p.px) { const u32 id = room(pic, p.w, p.h); texels(id, p.w, p.h, p.px, (u32)(p.w * p.h) * 4); e = at(pic); } if (e) e->uses++; return e; }
  void leave(int pic) { if (Held* e = at(pic)) e->uses--; }
  int sweep() { now(); for (int k = H.n - 1; k >= 0; k--) if (H.p[k].uses <= 0) { drop(game::TEX, H.p[k].id); H.p[k] = H.p[--H.n]; } return H.n; }
};
}
EX(pictureTold) void pictureTold(int k, u32 how, int flip, int srgb, int mips, const double* m) { using namespace build; PagePic* t = 0; for (int i = 0; i < PAGE_PICS.n; i++) if (PAGE_PICS.p[i].pic == k) t = PAGE_PICS.p + i; if (!t) t = &PAGE_PICS.add(); t->pic = k; t->l = {how, flip, srgb, mips, {}}; memcpy(t->l.m, m, 72); }
EX(albumNew) build::Album* albumNew() { build::Album* a = (build::Album*)halloc(sizeof(build::Album)); memset((void*)a, 0, sizeof *a); return a; }
EX(albumRoom) u32 albumRoom(build::Album* a, int pic, int w, int h) { return a->room(pic, w, h); } // (after penBegin)
EX(albumHas) u32 albumHas(build::Album* a, int pic) { const build::Album::Held* e = a->at(pic); return e ? e->id : 0; } // (its texture)
EX(albumSweep) int albumSweep(build::Album* a) { return a->sweep(); }
EX(albumFree) void albumFree(build::Album* a) { a->H.end(); a->free(); hfree(a); }

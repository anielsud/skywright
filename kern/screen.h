// What is done to the whole picture above Low, once a frame: ambient occlusion, the sun's shafts, a crash's shock, the air shimmering behind hot engines. The renderer has the passes
// (gfx/core/post.inl); here is which of them this frame wants and with what numbers, as its one record (SgPostScreen in gfx/core/skygfx.h: all of its state each time), sent when
// something in it changed. An effect too weak to be seen isn't wanted, and with none wanted there is no pass at all.
#pragma once
#include "pen.h"
#include "sonic.h"
namespace game {
struct ScreenNow { double want, shock, sun[2], shafts, tint[3], clock, occ[5], cam[48]; }; // (as the page writes it. want: the effects its tier, its switches and the machine have on now, 1 << each; occ: how wide the occlusion looks, a share of the distance, its least and most, m; how far off, m; how strong; cam: where the camera is, its view, its lens)
struct Screen : Kit {
  enum { AO = 1, SHAFTS = 2, SHOCK = 4, SHIMMER = 8 }; static const u32 R_SCREEN = 0x0252;
  struct Rec_ { u32 flags, mat[5]; float occ[5], sun[2], shafts, tint[3], shock, clock, seg[16], par[8]; } sent; ScreenNow now; static_assert(sizeof(Rec_) == 172, "SgPostScreen");
  void tell(const Rec_& r) { if (!differ(&r, &sent, sizeof r / 4)) return; sent = r; memcpy(PEN.t.rec(R_SCREEN, sizeof r / 4), &r, sizeof r); }
  // hot: the player's vehicle's hot air, or 0
  void frame(const Sonic* hot) {
    const int want = (int)now.want; Rec_ r; memset(&r, 0, sizeof r); static const int M[5] = {mat::post_screen, mat::post_ao, mat::post_ao_blur, mat::post_shafts, mat::post_shafts2}; for (int k = 0; k < 5; k++) r.mat[k] = this->mat[M[k]]; r.occ[3] = 1;
    if (want & AO && now.occ[4] > 0) { r.flags |= AO; for (int k = 0; k < 5; k++) r.occ[k] = (float)now.occ[k]; }
    if (want & SHAFTS && now.shafts > 0.01) { r.flags |= SHAFTS; r.sun[0] = (float)now.sun[0]; r.sun[1] = (float)now.sun[1]; r.shafts = (float)now.shafts; for (int k = 0; k < 3; k++) r.tint[k] = (float)now.tint[k]; }
    if (want & SHOCK && now.shock > 0.015) { r.flags |= SHOCK; r.shock = (float)now.shock; } // (under that it pulls the corners' colours apart by less than half a pixel at 1080p)
    if (want & SHIMMER && hot) { float o[24]; const int n = hot->haze(now.cam, now.cam + 16, now.cam + 32, o); if (n) { r.flags |= SHIMMER; r.clock = (float)now.clock; for (int i = 0; i < n; i++) { memcpy(r.seg + i * 4, o + i * 6, 16); memcpy(r.par + i * 2, o + i * 6 + 4, 8); } } }
    tell(r); end();
  }
  void off() { Rec_ r; memset(&r, 0, sizeof r); tell(r); } // (the renderer lets go of its materials, its views and its targets)
};
EX(screenNew) Screen* screenNew() { Screen* s = (Screen*)halloc(sizeof(Screen)); memset((void*)s, 0, sizeof(Screen)); s->sent.flags = 0xffffffff; return s; }
EX(screenNow) double* screenNow(Screen* s) { return (double*)&s->now; }
EX(screenFrame) void screenFrame(Screen* s, const Sonic* hot) { s->frame(hot); }
EX(screenOff) void screenOff(Screen* s) { s->off(); }
EX(screenFree) void screenFree(Screen* s) { s->free(); hfree(s); }
}

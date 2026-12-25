// The layers set up here (stage.h has how): what each takes to draw at this quality, its struct made, and all of it given back. Each is made in the module whose ground or flight it
// asks (a World's: the flash, the painted shadow, the landing lights; the rest the session's), from what it is of: a[], addresses mostly, as listed at each. The struct makes its
// own meshes, textures and instances in its first frame (show.h).
#pragma once
#include "show.h"
namespace game {
// how a layer is drawn: which kind of line (show.h), its place in the picture (src/gfx/layers.js ORDER), its layer's bit
struct Plan { i32 layer, kind, order; };
static const Plan PLANS[] = {{lays::world_sky, D_DOME, 47}, {lays::world_clouds_mesh, D_CUMULUS, 40}, {lays::world_deck, D_DECKS, 40}, {lays::world_space_sheet, D_CLOUDSEA, 40}, {lays::world_rain, D_DROPS, 40}, {lays::world_snow, D_DROPS, 40}, {lays::post_flare, D_FLARE, 63},
  {lays::fx, D_EFFECTS, 40}, {lays::fx_flash, D_FLASH, 40}, {lays::post_screen, D_SCREEN, 63}, {lays::F_ac_softShadow, D_SHADE, 40}, {lays::F_hud, D_HUD, 40}, {lays::F_nav, D_BEAMS, 40}};
static const Plan* planOf(int layer) { for (const Plan& p : PLANS) if (p.layer == layer) return &p; return 0; }
// the files a layer takes: -> how many, -1: it isn't drawn at this quality
static int takes(const Stage& S, int layer, int* f) {
  int n = 0; auto M = [&](int m) { f[n++] = S.twin(m); }; auto P = [&](int p) { f[n++] = PICTURES + p; }; auto told = [&](int k) { return S.fact[k] == 1; }; const int t = (int)S.in.tier, fx = (int)S.out.screen;
  switch (layer) {
    case lays::world_sky: M(mat::sky_lut); M(mat::sky_low); M(mat::sky_low_space); M(mat::sky_low_melt); P(pic::moon); P(pic::day); P(pic::lights); P(pic::noise); break;
    case lays::world_clouds_mesh: M(mat::cloud_low); P(pic::puffs); break; case lays::world_deck: M(mat::sky_lut); M(mat::deck_low); P(pic::noise); break; case lays::world_space_sheet: M(mat::sky_lut); M(mat::cloudsea_low); P(pic::noise); break;
    case lays::world_rain: M(mat::precip_low_rain); break; case lays::world_snow: M(mat::precip_low_snow); P(pic::glow); break; case lays::post_flare: if (!S.pp) return -1; M(mat::flare_low); break;
    case lays::fx: M(mat::fx_smoke_low); M(mat::fx_fire_low); if (told(fact::boatfx)) M(mat::trail_blend_low); if (told(fact::streaks)) M(mat::trail_add_low); M(mat::sonic_shell_low); M(mat::sonic_plasma_low); M(mat::sonic_ring_low); P(pic::puff); P(pic::glow); break; // (sonic: the player's, the other players')
    case lays::fx_flash: if (t == quality::LOW) return -1; M(mat::glow_quad_low); break;
    case lays::post_screen: if (!fx) return -1; M(mat::post_screen); if (fx & quality::AO) { M(mat::post_ao); M(mat::post_ao_blur); } if (fx & quality::SHAFTS) { M(mat::post_shafts); M(mat::post_shafts2); } break;
    case lays::F_ac_softShadow: if (S.sh) return -1; M(mat::soft_shadow); break; // (High, Ultra: the real one)
    case lays::F_hud: M(mat::hud_low); P(pic::ladder); P(pic::tape); break; case lays::F_nav: M(mat::landing_beam_low); M(mat::landing_pool_low); break; default: return -1;
  } return n;
}
// the sky's table of a World's weather: one, for all that read it (each holds its material)
static SkyTable* tableOf(Stage* S, Air* A, Weather* w) { A->tables = &S->tables; SkyTable* t = 0; for (int k = 0; k < S->tables.n; k++) if (S->tables.p[k]->w == w) t = S->tables.p[k]; if (!t) S->tables.push(t = tableNew(w)); t->mat[mat::sky_lut] = S->k[mat::sky_lut].id; t->users++; return t; }
static void tableLet(Stage* S, SkyTable* t) { if (--t->users) return; t->dropAll(); for (int k = 0; k < S->tables.n; k++) if (S->tables.p[k] == t) { S->tables.cut(k); break; } t->free(); hfree(t); }
template <class T> static T* blank() { T* t = (T*)halloc(sizeof(T)); memset((void*)t, 0, sizeof(T)); return t; }

// what the files of a layer are; asked for, held till holdLet (0: this quality hasn't the layer)
EX(holdNew) Hold* holdNew(Stage* S, int layer) { S->begin(); int f[16]; const int n = takes(*S, layer, f); return n < 0 ? 0 : S->hold(layer, f, n); }
EX(holdLet) void holdLet(Stage* S, Hold* h) { S->begin(); S->letAll(h); }
// a layer made, its files here. a: of the sky's, first the frame's air: then its World's weather (the dome, the decks, the sea of cloud), the clouds' field (the puffs), a number at random (the rain and the snow)
EX(layerNew) Kit* layerNew(Stage* S, const Hold* h, const double* a) {
  Kit* K = 0; Air* A = (Air*)(uptr)a[0]; const Plan& p = *planOf(h->layer);
  switch (h->layer) {
    case lays::world_sky: { Dome* d = aloft<Dome>(A); d->S = S; d->T = tableOf(S, A, (Weather*)(uptr)a[1]); K = d; break; }
    case lays::world_clouds_mesh: { Cumulus* c = aloft<Cumulus>(A); c->F = (CloudField*)(uptr)a[1]; c->atlas = S->pic(pic::puffs); K = c; break; }
    case lays::world_deck: { Decks* d = aloft<Decks>(A); d->T = tableOf(S, A, (Weather*)(uptr)a[1]); d->noise = S->pic(pic::noise); d->how = S->read(pic::noise); K = d; break; }
    case lays::world_space_sheet: { CloudSea* c = aloft<CloudSea>(A); c->T = tableOf(S, A, (Weather*)(uptr)a[1]); c->noise = S->pic(pic::noise); c->how = S->read(pic::noise); K = c; break; }
    case lays::world_rain: case lays::world_snow: { Drops* d = aloft<Drops>(A); d->snow = h->layer == lays::world_snow; d->glow = d->snow ? S->pic(pic::glow) : 0; d->scatter((u32)a[1]); K = d; break; }
    case lays::post_flare: K = aloft<Flare>(A); break;
    case lays::fx: { Effects* e = blank<Effects>(); e->pic[0] = S->pic(pic::puff); e->pic[1] = S->pic(pic::glow); K = e; break; }
    case lays::fx_flash: K = blank<Flash>(); break;
    case lays::post_screen: { Screen* s = blank<Screen>(); s->sent.flags = 0xffffffff; K = s; break; }
    case lays::F_ac_softShadow: { SoftShadow* s = blank<SoftShadow>(); s->has = -1; K = s; break; }
    case lays::F_hud: { Hud* u = blank<Hud>(); u->pic[0] = S->pic(pic::ladder); u->pic[1] = S->pic(pic::tape); K = u; break; }
    case lays::F_nav: K = blank<Beams>(); break;
  }
  S->wear(*K, *h); K->order = p.order; K->bits = 1; K->casts = S->casts(h->layer); return K;
}
EX(layerKind) int layerKind(int layer) { const Plan* p = planOf(layer); return p ? p->kind : -1; }
// all it made dropped, and it is gone. S: 0 in another module than the Stage's
EX(layerEnd) void layerEnd(Stage* S, int layer, Kit* K) {
  K->begin(); SkyTable* T = 0; const int kind = planOf(layer)->kind; if (kind == D_SCREEN) ((Screen*)K)->off(); // (before its materials go)
  if (kind == D_DOME) T = ((Dome*)K)->T; if (kind == D_DECKS) T = ((Decks*)K)->T; if (kind == D_CLOUDSEA) T = ((CloudSea*)K)->T; K->dropAll(); if (T) tableLet(S, T);
  switch (kind) {
    case D_DOME: case D_CUMULUS: case D_DECKS: case D_CLOUDSEA: case D_DROPS: case D_FLARE: aloftFree((Aloft*)K); return;
    case D_EFFECTS: ((Effects*)K)->sonic.free(); break; case D_HUD: hfree(((Hud*)K)->glass.p); hfree(((Hud*)K)->in.p); break; default: break;
  } K->free(); hfree(K);
}
// what the renderer read back for the sky's table: room for `bytes` of it, then which question it answers. -> the weather whose light is to be made again of it (weather.h light), or 0
EX(stageReadRoom) float* stageReadRoom(int bytes) { areset(); return (float*)aalloc((u32)bytes); }
EX(stageRead) Weather* stageRead(Stage* S, u32 id, const float* d) { for (int k = 0; k < S->tables.n; k++) { SkyTable* t = S->tables.p[k]; if (id >> 24 == (SkyTable::READS >> 24 | t->no)) return t->came(id, d) ? t->w : 0; } return 0; }
}

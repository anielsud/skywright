// The layers set up here (stage.h has how): what each takes to draw at this quality, its struct made, and all of it given back. Each is made in the module whose ground or flight it
// asks (a World's: the flash, the painted shadow, the landing lights; the rest the session's), from what it is of: a[], addresses mostly, as listed at each. The struct makes its
// own meshes, textures and instances in its first frame (show.h).
#pragma once
#include "show.h"
namespace game {
enum { GROUND_ORDER = 24, TREE_ORDER = 39, CANOPY_ORDER = 33 }; // (the trees: after the ground and the buildings, which reject their fragments by depth first (a shader with discard can't write early depth itself), before the sky; the canopy: just after the ground)
// how a layer is drawn: which kind of line (show.h), its place in the picture (src/gfx/layers.js ORDER), its layer's bits
struct Plan { i32 layer, kind, order, bits = 1; };
static const Plan PLANS[] = {{lays::world_sky, D_DOME, 47}, {lays::world_clouds_mesh, D_CUMULUS, 40}, {lays::world_deck, D_DECKS, 40}, {lays::world_space_sheet, D_CLOUDSEA, 40}, {lays::world_rain, D_DROPS, 40}, {lays::world_snow, D_DROPS, 40}, {lays::post_flare, D_FLARE, 63},
  {lays::fx, D_EFFECTS, 40}, {lays::fx_flash, D_FLASH, 40}, {lays::post_screen, D_SCREEN, 63}, {lays::F_ac_softShadow, D_SHADE, 40}, {lays::F_hud, D_HUD, 40}, {lays::F_ladder, D_LADDER, 40, 4}, {lays::F_nav, D_BEAMS, 40},
  {lays::world_terrain, D_GROUND, GROUND_ORDER, 1 | 16}, {lays::world_patch, D_GROUND, GROUND_ORDER, 1 | 16}, {lays::world_detail, D_GROUND, GROUND_ORDER, 1 | 16}, {lays::world_tiles_group, D_GROUND, GROUND_ORDER, 1 | 16}, {lays::airport_road, D_GROUND, GROUND_ORDER, 1 | 16}, {lays::world_squares, D_SQUARES, GROUND_ORDER, 1 | 16},
  {lays::world_crowd_furn, D_STOOD, 8}, {lays::world_towns_signs, D_STOOD, 8},
  {lays::world_towns_bridges, D_STOOD, 8, 1 | 32}, {lays::world_towns_bridgeLights, D_STOOD, 40}, {lays::world_towns_chunks, D_HOMES, 8, 1 | 32}, {lays::world_towns_rails, D_TRACKS, 8}, {lays::world_towns_river, D_RIVER, 8}, {lays::world_towns_city, D_CITY, 8, 1 | 32},
  {lays::airport_ground, D_AIRSIDE, 8}, {lays::airport_nameBoard, D_AIRSIDE, 8}, {lays::airport_fence, D_AIRSIDE, 8}, {lays::world_airfield_signs, D_AIRSIDE, 8}, {lays::world_airportLOD, D_AIRSIDE, 8}, {lays::world_radar, D_AIRSIDE, 8}, {lays::world_beacon, D_AIRSIDE, 8}, {lays::world_sock, D_AIRSIDE, 8}, {lays::airport_lights, D_AIRSIDE, 40}, {lays::world_papi, D_AIRSIDE, 40}, {lays::world_rabbit, D_AIRSIDE, 40},
  {lays::traffic_cars, D_ROAM, 8}, {lays::traffic_signals, D_ROAM, 8}, {lays::traffic_trains, D_ROAM, 8}, {lays::traffic_birds, D_ROAM, 8}, {lays::traffic_boats, D_ROAM, 8}, {lays::traffic_pattern, D_ROAM, 8}, {lays::traffic_heli, D_ROAM, 8}, {lays::world_parked, D_ROAM, 8}, {lays::world_marina_boats, D_ROAM, 8}, {lays::world_destruct_group, D_ROAM, 8}, {lays::world_crowd_group, D_THRONG, 8},
  {lays::farfield, D_FARLAND, 8, 1 | 16}, {lays::canopy, D_CANOPY, CANOPY_ORDER}, {lays::world_flora_group, D_TREES, TREE_ORDER}, {lays::tunnel_set, D_TUNNEL, 8}, {lays::env_root, D_HANGAR, 8}, {lays::hangar_props, D_ROAM, 8},
  {lays::stuntPark, D_SITED, 8}, {lays::evelJump, D_SITED, 8}, {lays::evelJump_chute, D_SITED, 8}, {lays::waterPark, D_SITED, 8}, {lays::world_pad_group, D_SITED, 8}, {lays::world_marina_group, D_SITED, 8}, {lays::world_helipads_group, D_SITED, 8}, {lays::world_towns_landmarks, D_SITED, 8, 1 | 32}, {lays::F_mission_group, D_SITED, 8}, {lays::F_chute, D_SITED, 8}, {lays::world_parts, D_PARTS, 8}, {lays::world_water, D_SEA, 16}, {lays::world_streams_group, D_RIBBONS, 8}, {lays::world_falls_group, D_FALLS, 40}};
static const Plan* planOf(int layer) { for (const Plan& p : PLANS) if (p.layer == layer) return &p; return 0; }
// the files a layer takes: -> how many, -1: it isn't drawn at this quality
static int takes(const Stage& S, int layer, int* f) {
  int n = 0; auto M = [&](int m) { f[n++] = S.twin(m); }; auto P = [&](int p) { f[n++] = PICTURES + p; }; auto told = [&](int k) { return S.fact[k] != 0; }; auto ladder = [&](int l) { const land::Ladder& L = land::LADDERS[l]; const bool lamps = told(fact::lamps) && told(fact::city); for (int i = 0; i < L.n; i++) if (lamps || !(L.r[i].has & land::NEED_L)) M(L.r[i].out); if (lamps && l == land::L_CORE) P(pic::streets); }; const int t = (int)S.in.tier < 0 ? 0 : (int)S.in.tier, fx = (int)S.out.screen;
  switch (layer) {
    case lays::world_sky: M(mat::sky_lut); M(mat::sky_low); M(mat::sky_low_space); M(mat::sky_low_melt); P(pic::moon); P(pic::day); P(pic::lights); P(pic::noise); break;
    case lays::world_clouds_mesh: M(mat::cloud_low); P(pic::puffs); break; case lays::world_deck: M(mat::sky_lut); M(mat::deck_low); P(pic::noise); break; case lays::world_space_sheet: M(mat::sky_lut); M(mat::cloudsea_low); P(pic::noise); break;
    case lays::world_rain: M(mat::precip_low_rain); break; case lays::world_snow: M(mat::precip_low_snow); P(pic::glow); break; case lays::post_flare: if (!S.pp) return -1; M(mat::flare_low); break;
    case lays::fx: M(mat::fx_smoke_low); M(mat::fx_fire_low); M(mat::wake_low); /* (the wake: a flight that has no boat yet may get into one) */ if (told(fact::streaks)) M(mat::trail_add_low); M(mat::sonic_shell_low); M(mat::sonic_plasma_low); M(mat::sonic_ring_low); P(pic::puff); P(pic::glow); break; // (sonic: the player's, the other players')
    case lays::fx_flash: if (t == quality::LOW) return -1; M(mat::glow_quad_low); break;
    case lays::post_screen: if (!fx) return -1; M(mat::post_screen); if (fx & quality::AO) { M(mat::post_ao); M(mat::post_ao_blur); } if (fx & quality::SHAFTS) { M(mat::post_shafts); M(mat::post_shafts2); } break;
    case lays::F_ac_softShadow: if (S.sh) return -1; M(mat::soft_shadow); break; // (High, Ultra: the real one)
    case lays::F_hud: M(mat::hud_low); P(pic::ladder); P(pic::tape); break; case lays::F_ladder: M(mat::mark_low); break; case lays::F_nav: M(mat::landing_beam_low); M(mat::landing_pool_low); break;
    case lays::farfield: M(mat::farfield_low); if (told(fact::rock) || told(fact::city)) M(mat::farfield_rock); break; case lays::canopy: M(mat::canopy_low); break;
    case lays::world_flora_group: M(mat::veg_low); M(mat::veg_low_rock); M(mat::octimp_low); M(mat::octimp_low_solid); M(mat::impcap_low); M(mat::impsup_low); if (t <= quality::MEDIUM) M(mat::tree_far); if (t == quality::MEDIUM) f[n++] = mat::veg_low; break; // (the grass at Medium: no shadow falls on it)
    case lays::world_terrain: case lays::world_patch: case lays::world_tiles_group: ladder(land::L_CORE); break; case lays::world_detail: ladder(land::L_DETAIL); break;
    case lays::airport_road: M(mat::street_low_tarmac_vl); M(mat::street_low_tarmac_vl_lamp); break;
    case lays::airport_ground: case lays::airport_nameBoard: case lays::world_airfield_signs: case lays::world_beacon: M(mat::inst_std_low); break; case lays::airport_fence: M(mat::inst_std_low_mask); break; case lays::airport_lights: case lays::world_papi: case lays::world_rabbit: M(mat::lamp_pts_low); P(pic::glow); break;
    case lays::world_airportLOD: case lays::world_radar: M(mat::building_low_ddn); P(pic::walls_low + t); break; case lays::world_sock: M(mat::inst_std_low); M(mat::vehicle_lean_skin_r); P(pic::grime); P(pic::panels); break;
    case lays::stuntPark: case lays::evelJump: M(mat::crowd_low); M(mat::inst_std_low); M(mat::struct_low_vcol_em); M(mat::struct_low); M(mat::glow_quad_low); P(pic::glow); P(pic::dirt); break; case lays::waterPark: M(mat::crowd_low); M(mat::inst_std_low); M(mat::struct_low_vcol_em); M(mat::struct_low); break; case lays::evelJump_chute: M(mat::struct_low_vcol_em); break; // (their boards' picture: whoever asks says which)
    case lays::world_pad_group: case lays::world_marina_group: M(mat::building_low_ddn); M(mat::lamp_pts_low); P(pic::glow); P(pic::walls_low + t); break; case lays::F_mission_group: M(mat::struct_low); break; case lays::F_chute: M(mat::struct_low_vcol); break;
    case lays::world_helipads_group: M(mat::inst_std_low); M(mat::inst_std_low_mask); M(mat::struct_low_vcol); M(mat::struct_low_vcol_em); M(mat::glow_quad_low); M(mat::lamp_pts_low); P(pic::glow); break; case lays::world_towns_landmarks: if (told(fact::city)) { M(mat::struct_low_vcol_em); M(mat::struct_low); M(mat::crowd_low); M(mat::inst_std_low); M(mat::inst_std_low_blend); M(mat::lamp_pts_low); P(pic::glow); } M(mat::struct_low_line); break;
    case lays::world_parts: M(mat::parts_low); M(mat::lamp_pts_low); P(pic::glow); if (told(fact::signs)) { M(mat::sign_low); P(pic::signs_text); } break;
    case lays::world_water: { M(mat::sky_lut); if (S.in.tier > 1) M(mat::mirror_solid); if (told(fact::rain) && told(fact::city) && t >= quality::MEDIUM) M(mat::mirror_streak); const i32 r = S.fact[fact::reef]; for (int k = 0; k < 2; k++) { if (k ? r == 0 : r == 1) continue; M(k ? mat::water_low_reef : mat::water_low); if (told(fact::shore)) M(k ? mat::water_low_shore_reef : mat::water_low_shore); M(k ? mat::water_low_vdepth_reef : mat::water_low_vdepth); } break; }
    case lays::world_streams_group: M(mat::stream_low); break; case lays::world_falls_group: M(mat::fall_low); M(mat::fall_low_mist); break;
    case lays::world_squares: if (told(fact::rain) && told(fact::city) && t >= quality::MEDIUM) { M(mat::squares_strip_wet); M(mat::squares_pave_wet); M(mat::squares_town_pave_wet); M(mat::track_low); P(pic::track_d); P(pic::track_n); P(pic::track_m); P(pic::lots); P(pic::grit); break; } /* (mirrored.h) */ M(mat::squares_strip); if (!told(fact::city)) { M(mat::squares_land); break; } M(mat::squares_low); M(mat::track_low); P(pic::track_d); P(pic::track_n); P(pic::track_m); if (quality::GROUNDS[t].pave) { M(mat::squares_pave); M(mat::squares_town_pave); P(pic::lots); } else M(mat::squares_town); P(pic::grit); break;
    case lays::world_crowd_furn: if (t < quality::MEDIUM || !told(fact::crowd)) return -1; M(mat::inst_std_low); M(mat::inst_std_low_blend); P(pic::street); P(pic::blob); break; case lays::world_towns_signs: if (t < quality::MEDIUM || !told(fact::city)) return -1; M(mat::inst_std_low); P(pic::signs); break;
    case lays::world_towns_bridges: M(mat::building_low_ddn); if (t == quality::LOW) M(mat::struct_low_line); else if (told(fact::city)) M(mat::struct_low_cable); P(pic::walls_low); break; case lays::world_towns_bridgeLights: if (t < quality::ULTRA) return -1; M(mat::lamp_pts_low); P(pic::glow); break;
    case lays::world_towns_chunks: M(Walled::wallMat(t, Walled::EITHER)); M(Walled::wallMat(t, Walled::CUT)); M(mat::building_low_dd); P(pic::walls_low + t); break;
    case lays::world_towns_rails: M(mat::struct_low); break; case lays::world_towns_river: M(mat::river_low); P(pic::ripples); break;
    case lays::world_towns_city: M(mat::building_low_dd); M(mat::building_low_fdd); if (told(fact::unlit)) M(Walled::farMat(t, false)); if (told(fact::lamps)) { M(Walled::farMat(t, true)); P(pic::streets); } if (t >= quality::HIGH) M(mat::building_low_f); else { M(t ? mat::furn_lean_r : mat::furn_lean); M(t ? mat::furn_lean_cut_r : mat::furn_lean_cut); }
      { static const int W[5] = {Walled::EITHER, Walled::PLAIN, Walled::GROUND, Walled::CUT, Walled::WHOLE}; for (const int w : W) M(Walled::wallMat(t, w)); } P(pic::walls_low + t); break;
    case lays::traffic_cars: { const bool half = t < quality::HIGH; M(mat::inst_std_low_mask); M(mat::inst_std_low_blend); M(mat::lamp_pts_low); P(half ? pic::cars_half : pic::cars); P(half ? pic::cars_data_half : pic::cars_data); P(pic::blob); P(pic::glow); break; } case lays::traffic_trains: M(mat::inst_std_low_train); M(mat::inst_std_low); if (told(fact::city)) { P(t < quality::HIGH ? pic::raceway_half : pic::raceway); P(pic::raceway_data); P(pic::raceway_more); } { const int o = told(fact::city) ? 0 : pic::trains2 - pic::trains; P((t < quality::HIGH ? pic::trains_half : pic::trains) + o); P(pic::trains_data + o); P(pic::trains_more + o); } P(pic::trains_close); break; case lays::traffic_signals: case lays::traffic_birds: M(mat::inst_std_low); break;
    case lays::traffic_boats: M(mat::inst_std_low); M(mat::vehicle_low_l0); M(mat::vehicle_lean_skin_r); P(pic::grime); P(pic::panels); break;
    case lays::traffic_pattern: case lays::traffic_heli: case lays::world_parked: case lays::world_marina_boats: { static const int V[] = {mat::inst_std_low, mat::inst_std_low_blend, mat::building_low_ddn, mat::vehicle_lamp_low, mat::vehicle_low_a, mat::vehicle_low_l0, mat::vehicle_low_l8, mat::vehicle_low, mat::vehicle_low_blend_l0, mat::vehicle_low_blend, mat::vehicle_low_add_l0, mat::vehicle_lean_px, mat::vehicle_lean_cc, mat::vehicle_lean_skin, mat::vehicle_lean_grime, mat::vehicle_lean_e1, mat::vehicle_lean_e2, mat::vehicle_lean_e3, mat::vehicle_lean_glass, mat::vehicle_lean_rmap, mat::vehicle_lean_decal, mat::vehicle_lean_unlit, mat::vehicle_lean_skin_r, mat::vehicle_lean_skin_w, mat::vehicle_lean_grime_w, mat::vehicle_lean_e1_w, mat::vehicle_lean_e2_w, mat::vehicle_lean_e3_w}; for (const int m : V) M(m); int o[pic::COUNT]; const bool parked = layer == lays::world_parked; const int k = parked || layer == lays::world_marina_boats ? standing::pictures(parked ? 0 : standing::PLANES, parked ? (int)standing::PLANES : standing::FILE_ ? standing::kinds() : 0, o) : rigs::pictures(layer == lays::traffic_heli ? HELI : PLANE, o); for (int i = 0; i < k; i++) P(o[i]); P(pic::walls_low + t); break; }
    case lays::world_destruct_group: M(mat::inst_std_low); M(mat::inst_std_low_blend); M(mat::building_low_ddn); M(mat::cavity_low); P(pic::soot); P(pic::walls_low + t); break;
    case lays::world_crowd_group: if (!told(fact::crowd)) return -1; M(mat::crowd_low); break;
    case lays::tunnel_set: M(mat::hangar_low); M(mat::hangar_low_blend); M(mat::hangar_flat_low); M(mat::tunnel_flow_low); M(mat::tunnel_cone_low); P(pic::tunnel_sign); break;
    case lays::hangar_props: M(mat::inst_std_low); M(mat::inst_std_low_blend); break;
    case lays::env_root: M(mat::hangar_low); M(mat::hangar_low_floor); M(mat::hangar_low_blend); M(mat::hangar_sky_low); M(mat::hangar_flat_low); if (t >= quality::HIGH) { M(mat::hangar_floor_refl); M(mat::hangar_shaft); } if (t == quality::ULTRA) M(mat::hangar_dust); P(pic::hangar_signs); P(pic::hangar_hills); for (const rooms::Pair& p : rooms::WALLS_) { P(p.small); if (t >= quality::HIGH) P(p.big); } break; // (High, Ultra: the small ones too, there while the big come, and at the next change of quality)
    default: return -1;
  } return n;
}
// the sky's table of a World's weather: one, for all that read it (each holds its material)
static SkyTable* tableOf(Stage* S, Air* A, Weather* w) { A->tables = &S->tables; SkyTable* t = 0; for (int k = 0; k < S->tables.n; k++) if (S->tables.p[k]->w == w) t = S->tables.p[k]; if (!t) S->tables.push(t = tableNew(w)); t->mat[mat::sky_lut] = S->k[mat::sky_lut].id; t->users++; return t; }
static void reachOf(double& near, double& far) { near = SQS.R.near; far = SQS.R.far; }
static void dressed(Stage* S, const Hold& h, Kit* K) { const Plan& p = *planOf(h.layer); S->wear(*K, h); K->order = p.order; K->bits = p.bits; K->casts = S->casts(h.layer); K->age = PEN.age; } // (before what it draws is made)
static void tableLet(Stage* S, SkyTable* t) { if (--t->users) return; t->dropAll(); for (int k = 0; k < S->tables.n; k++) if (S->tables.p[k] == t) { S->tables.cut(k); break; } t->free(); hfree(t); }
template <class T> static T* blank() { T* t = (T*)halloc(sizeof(T)); memset((void*)t, 0, sizeof(T)); return t; }

// what the files of a layer are; asked for, held till holdLet (0: this quality hasn't the layer). more: a picture besides, its asker's choice (-1: none)
EX(holdNew) Hold* holdNew(Stage* S, int layer, int more) { S->begin(); int f[MOST_FILES], n = takes(*S, layer, f); if (n < 0) return 0; if (more >= 0) f[n++] = PICTURES + more; return S->hold(layer, f, n, more); }
EX(holdLet) void holdLet(Stage* S, Hold* h) { S->begin(); S->letAll(h); }
// the trees as the page has them: what they are drawn from (grove.h; no grass: 0), their numbers, how many forms there are, then where the forms and the plants are; which form is each of the grass's (-1: none)
struct PlantForm { double corners, indices, pos, uv, nor, col, wind, idx, wide, box[6]; }; // (a plant's form, assets/models/plants.bin.gz: src/plantModels.js; wide: its uv as f32; its box: low corner, high corner)
struct Greens { double grove, lawn, plants, rich, detail, gx, gy, oct, cell, band, forms, form, plant, grass[3]; };
static grove::Trees* greens(Stage* S, const Greens& g) {
  static const Attr A[2][5] = {{{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, U16 | 1, NORM, 0, 4}, {CUSTOM0, 2, I8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 3, F16 | 3, 0, 0, 8}, {CUSTOM0 + 2, 4, U8 | 3, NORM, 0, 4}}, {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}, {CUSTOM0, 2, I8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 3, F16 | 3, 0, 0, 8}, {CUSTOM0 + 2, 4, U8 | 3, NORM, 0, 4}}};
  const i32 n[7] = {(i32)g.plants, (i32)g.rich, (i32)g.detail, (i32)g.gx, (i32)g.gy, (i32)g.oct, (i32)g.cell}; grove::Plant* P = (grove::Plant*)(uptr)g.plant; grove::Trees* t = grove::treesNew((grove::Grove*)(uptr)g.grove, (grove::Lawn*)(uptr)g.lawn, n, P, g.band); t->age = PEN.age;
  u32* id = anew<u32>((int)g.forms + 1); for (int k = 0; k < (int)g.forms; k++) {
    const PlantForm& f = ((const PlantForm*)(uptr)g.form)[k]; const bool w = f.wide != 0; const u32 c = (u32)f.corners; auto at = [](double p) { return (const void*)(uptr)p; }; const Buf B[5] = {{at(f.pos), c * 12}, {at(f.uv), c * (w ? 8 : 4)}, {at(f.nor), c * 4}, {at(f.col), c * 8}, {at(f.wind), c * 4}};
    Box b; for (int q = 0; q < 3; q++) { b.c[q] = (float)((f.box[q] + f.box[q + 3]) / 2); b.h[q] = (float)((f.box[q + 3] - f.box[q]) / 2); } id[k] = t->mesh((int)c, A[w], 5, B, 5, at(f.idx), (int)f.indices, b);
  }
  for (int k = 0; k < t->nP; k++) { t->P[k].far = id[t->P[k].far]; t->P[k].near = t->detail ? id[t->P[k].near] : 0; if (t->P[k].mid) t->P[k].mid = id[t->P[k].mid - 1]; } for (int k = 0; k < 3; k++) t->patch[k].mesh = g.grass[k] < 0 ? 0 : id[(int)g.grass[k]];
  u8* w = anew<u8>(4); memset(w, 255, 4); t->texels(t->pic[grove::BLANK] = t->texture(1, 1, RGBA8), 1, 1, w, 4); t->coverMat = S->k[(int)S->in.tier == quality::MEDIUM ? (int)mat::veg_low : S->twin(mat::veg_low)].id; return t;
}

// a layer made, its files here. The records it writes at once, if any, are on the tape, and what `a` points at lies still till they are sent. a: of the sky's, first the frame's air: then its World's weather (the dome, the decks, the sea of cloud), the clouds' field (the puffs), a number at random (the rain and the snow). The water: the frame's air, its World's (waters.h WaterBed), the lakes (Sea::open); the streams: the air, theirs (Spilt), the water's colour, the banks'; the falls: the air, theirs. The canopy: its blocks (canopy.h); the trees: Greens. The ground's: its World's (scene.h Soil), then the core's heights, cells a side, half its side and a cell's; a square round the camera (closeup.h); the airport's own road, and all of the airport's: the airport (airport.h). What stands: the same, then how many shapes and where they are (stood.h Given); the city's signs (signs.h); the bridges (stood.h Arches); how many lights, where and their colours. The towns': the same, then the World's houses (homes.h), city (cityDraw.h) or railways (tracks.h); the river: a Given, its colour. The sites': the same, then what stands there: a park: where (3), its angle, how near it is drawn, its lot (sitesBuild.h Site, or 0), its shapes (stood.h Given: how many, where), sited.h EARTH to POOL; the parachute: the parks (parks.h), its shape; the launch pad, the marina: the Site; the helipads: how many, their Roofs, their shapes (seven each, then a sock); the landmarks: how many forms the statue has, its shapes (and its flame), a matrix each, how near each (pairs), a flame or not, how many corners the cables', where; the rings: the race (missions.h)
EX(layerNew) Kit* layerNew(Stage* S, const Hold* h, const double* a) {
  PEN.t.clear(); Kit* K = 0; Air* A = (Air*)(uptr)a[0]; const Plan& p = *planOf(h->layer);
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
    case lays::F_ladder: K = blank<Ladder>(); break;
    case lays::farfield: { FarLand* f = blank<FarLand>(); f->of = (Soil*)A; f->rock = f->of && (f->of->desert != 0 || f->of->city != 0); K = f; break; }
    case lays::world_terrain: { Ground* g = ground::open(S, (Soil*)A, h->layer, true); dressed(S, *h, g); ground::core(*g, (const float*)(uptr)a[1], (int)a[2], a[3], a[4]); K = g; break; }
    case lays::world_patch: case lays::world_detail: { Ground* g = ground::open(S, (Soil*)A, h->layer, false); dressed(S, *h, g); ground::close(*g, (CloseUp*)(uptr)a[1], h->layer == lays::world_detail); K = g; break; }
    case lays::world_tiles_group: { Soil* s = (Soil*)A; Ground* g = s->rest; s->rest = 0; if (g && !g->live()) { ground::end(g); g = 0; s->tiles.n = 0; } if (g) { g->S = S; dressed(S, *h, g); ground::feed(*g); g->wake(); } else { g = ground::outer(S, s); dressed(S, *h, g); } K = g; break; } // (the last one's tiles, left in the renderer, are this one's)
    case lays::airport_road: { Ground* g = ground::open(S, (Soil*)A, h->layer, false); dressed(S, *h, g); airside::road(*g, *(const airport::Airport*)(uptr)a[1]); K = g; break; }
    case lays::airport_ground: case lays::airport_lights: case lays::airport_nameBoard: case lays::airport_fence: case lays::world_papi: case lays::world_rabbit: case lays::world_airfield_signs: case lays::world_airportLOD: case lays::world_radar: case lays::world_beacon: case lays::world_sock:
      { airside::Airside* s = airside::open(S, (Soil*)A, h->layer, (airport::Airport*)(uptr)a[1]); dressed(S, *h, s); airside::make(*s); K = s; break; }
    case lays::stuntPark: case lays::evelJump: case lays::waterPark: case lays::evelJump_chute: case lays::world_pad_group: case lays::world_marina_group: case lays::world_helipads_group: case lays::world_towns_landmarks: case lays::F_mission_group: case lays::F_chute:
      { sited::Sited* s = sited::open(S, (Soil*)A, h->layer, h->more); dressed(S, *h, s); sited::make(*s, a); K = s; break; }
    case lays::world_water: { Sea* s = aloft<Sea>(A); s->S = S; s->T = tableOf(S, A, (Weather*)(uptr)a[8]); dressed(S, *h, s); s->open((const WaterBed*)(uptr)a[1], a + 2); K = s; break; }
    case lays::world_streams_group: { Ribbons* r = aloft<Ribbons>(A); dressed(S, *h, r); r->make(*(const Spilt*)(uptr)a[1], hexOf((u32)a[2]), hexOf((u32)a[3])); K = r; break; }
    case lays::world_falls_group: { Falls* f = aloft<Falls>(A); dressed(S, *h, f); f->make(*(const Spilt*)(uptr)a[1]); K = f; break; }
    case lays::world_squares: K = blank<Sheets>(); break; case lays::world_parts: K = partsShown::open(S, (const Soil*)A, (const float*)(uptr)a[1]); break;
    case lays::world_crowd_furn: { Stood* s = stood::open(S, (Soil*)A, h->layer, FURN); dressed(S, *h, s); for (const char* k : THING) stood::many(*s, stood::BENCHES, sited::shapeNo(models::in(models::STORE->furniture, k))); models::rest(); { static const float P[12] = {-.5f, .025f, .5f, .5f, .025f, .5f, .5f, .025f, -.5f, -.5f, .025f, -.5f}, N[12] = {0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0}, U[8] = {0, 0, 1, 0, 1, 1, 0, 1}; static const u16 I[6] = {0, 1, 2, 0, 2, 3}; stood::many(*s, stood::SHADES, {4, P, N, U, 0, I, 6, 2, {}}); } K = s; break; }
    case lays::world_towns_signs: { Stood* s = stood::open(S, (Soil*)A, h->layer, SIGNS_); ((Signs*)(uptr)a[1])->again(); stood::wear(*s, stood::SHOP_SIGNS); stood::wear(*s, stood::STREET_SIGNS); stood::wear(*s, stood::SCREENS); K = s; break; } // (signs.h's runs, in their order)
    case lays::world_towns_bridges: { Stood* s = stood::open(S, (Soil*)A, h->layer, SPANS); dressed(S, *h, s); stood::bridges(*s, *(const Arches*)(a + 1)); K = s; break; }
    case lays::world_towns_bridgeLights: { Stood* s = stood::open(S, (Soil*)A, h->layer, FIXED); dressed(S, *h, s); stood::lights(*s, stood::NECKLACE, (int)a[1], (const float*)(uptr)a[2], (const float*)(uptr)a[3]); K = s; break; }
    case lays::world_towns_chunks: { Homes* H = (Homes*)(uptr)a[1]; towns::of(*H, S, (Soil*)A); H->caster = S->casts(h->layer); K = H; break; }
    case lays::world_towns_city: { City* H = (City*)(uptr)a[1]; towns::of(*H, S, (Soil*)A); H->caster = S->casts(h->layer); K = H; break; }
    case lays::world_towns_rails: { Tracks* T = (Tracks*)(uptr)a[1]; T->of = (Soil*)A; K = T; break; }
    case lays::world_towns_river: { River* r = blank<River>(); dressed(S, *h, r); towns::river(*r, S, (Soil*)A, *(const Given*)(uptr)a[1], (u32)a[2]); K = r; break; }
    case lays::traffic_cars: { Roam* r = roam::open(S, (Soil*)A, h->layer, CARS); dressed(S, *h, r); roam::cars(*r, *(const Street*)(uptr)a[1]); K = r; break; }
    case lays::traffic_signals: { Roam* r = roam::open(S, (Soil*)A, h->layer, SIGNALS); dressed(S, *h, r); roam::signals(*r); K = r; break; }
    case lays::traffic_trains: { Roam* r = roam::open(S, (Soil*)A, h->layer, TRAINS); dressed(S, *h, r); roam::trains_(*r); K = r; break; }
    case lays::traffic_birds: { Roam* r = roam::open(S, (Soil*)A, h->layer, BIRDS); dressed(S, *h, r); roam::birds(*r, a[2] != 0); K = r; break; }
    case lays::traffic_boats: { Roam* r = roam::open(S, (Soil*)A, h->layer, BOATS_); dressed(S, *h, r); roam::boats(*r, *(Movers*)(uptr)a[1]); K = r; break; }
    case lays::traffic_pattern: case lays::traffic_heli: { const int k = h->layer == lays::traffic_heli ? HELI : PLANE; Roam* r = roam::open(S, (Soil*)A, h->layer, RIG, k); dressed(S, *h, r); rigs::open(*r, *(Movers*)(uptr)a[1], k); K = r; break; }
    case lays::world_parked: { Roam* r = roam::open(S, (Soil*)A, h->layer, AREA); dressed(S, *h, r); standing::planes(*r, *(airport::Airport*)(uptr)a[1]); K = r; break; } case lays::world_marina_boats: { Roam* r = roam::open(S, (Soil*)A, h->layer, AREA); dressed(S, *h, r); standing::boats(*r, (const double*)(uptr)a[1]); K = r; break; }
    case lays::world_destruct_group: { Roam* r = roam::open(S, (Soil*)A, h->layer, DEBRIS); dressed(S, *h, r); debris::open(*r); K = r; break; }
    case lays::world_crowd_group: K = throngNew((Crowd*)(uptr)a[1], (const i32*)(uptr)a[2], (u8*)(uptr)a[3], (const double*)(uptr)a[4]); break;
    case lays::tunnel_set: { Chamber* r = blank<Chamber>(); r->S = S; dressed(S, *h, r); rooms::tunnel(*r, (const Flow*)A); K = r; break; } // (its smoke)
    case lays::hangar_props: { const bool big = a[0] != 0, few = a[1] != 0; Roam* r = roam::open(S, 0, h->layer, FIXED); dressed(S, *h, r); props::open(*r, big, few); K = r; break; } // (its pictures: src/roomProps.js)
    case lays::env_root: { double q[7]; memcpy(q, a, 56); Chamber* r = blank<Chamber>(); r->S = S; dressed(S, *h, r); rooms::hangar(*r, (const bench::Hangar::Out*)A, q + 1); K = r; break; } // (its session; then src/hangarFloor.js HANGAR_LOOK)
    case lays::canopy: { canopy::Canopy* c = (canopy::Canopy*)(uptr)a[0]; c->anew_(); K = c; break; }
    case lays::world_flora_group: K = greens(S, *(const Greens*)a); break;
  }
  S->wear(*K, *h); K->order = p.order; K->bits = p.bits; K->casts = S->casts(h->layer) || (h->layer == lays::world_flora_group && S->sh); return K; /* (the trees say themselves which of them throw one: the near models) */
}
EX(layerKind) int layerKind(int layer) { const Plan* p = planOf(layer); return p ? p->kind : -1; }
// all it made dropped, and it is gone. S: 0 in another module than the Stage's
EX(layerEnd) void layerEnd(Stage* S, int layer, Kit* K) {
  K->begin(); SkyTable* T = 0; const int kind = planOf(layer)->kind; if (layer == lays::world_tiles_group && ((Ground*)K)->of->stays) { Ground* g = (Ground*)K; g->rest(); g->of->rest = g; return; } if (kind == D_SCREEN) ((Screen*)K)->off(); // (before its materials go)
  if (kind == D_CITY || kind == D_HOMES || kind == D_TRACKS) { if (kind == D_CITY) ((City*)K)->leave(0); else if (kind == D_HOMES) ((Homes*)K)->leave(0); else ((Tracks*)K)->leave(false); return; } // (the World's: src/lastingK.js)
  if (kind == D_DOME) T = ((Dome*)K)->T; if (kind == D_DECKS) T = ((Decks*)K)->T; if (kind == D_CLOUDSEA) T = ((CloudSea*)K)->T; if (kind == D_SEA) T = ((Sea*)K)->T; K->dropAll(); if (T) tableLet(S, T);
  switch (kind) {
    case D_DOME: case D_CUMULUS: case D_DECKS: case D_CLOUDSEA: case D_DROPS: case D_FLARE: case D_RIBBONS: case D_FALLS: aloftFree((Aloft*)K); return; case D_SEA: ((Sea*)K)->leave(); aloftFree((Aloft*)K); return;
    case D_EFFECTS: ((Effects*)K)->sonic.free(); break; case D_HUD: hfree(((Hud*)K)->glass.p); hfree(((Hud*)K)->in.p); break;
    case D_GROUND: if (layer == lays::world_tiles_group) ((Ground*)K)->of->tiles.n = 0; ground::end((Ground*)K); return; case D_STOOD: case D_AIRSIDE: stood::end((Stood*)K); return; case D_ROAM: roam::end((Roam*)K); return; case D_THRONG: throngEnd((Throng*)K); return; case D_TUNNEL: case D_HANGAR: ((Chamber*)K)->end_(); hfree(K); return; case D_SITED: sited::end((sited::Sited*)K); return; case D_SQUARES: ((Sheets*)K)->room(); hfree(((Sheets*)K)->rims.p); break;
    case D_PARTS: pdFree((PartsDraw*)K); return; case D_TREES: ((grove::Trees*)K)->end_(); return; case D_CANOPY: return; /* (its blocks outlive the layer: the World's, src/farCanopy.js) */ default: break;
  } K->free(); hfree(K);
}
// what the renderer read back for the sky's table: room for `bytes` of it, then which question it answers. -> the weather whose light is to be made again of it (weather.h light), or 0
EX(stageReadRoom) float* stageReadRoom(int bytes) { areset(); return (float*)aalloc((u32)bytes); }
EX(stageRead) Weather* stageRead(Stage* S, u32 id, const float* d) { for (int k = 0; k < S->tables.n; k++) { SkyTable* t = S->tables.p[k]; if (id >> 24 == (SkyTable::READS >> 24 | t->no)) return t->came(id, d) ? t->w : 0; } return 0; }
}

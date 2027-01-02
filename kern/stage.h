// Setting the layers up: what a layer needs before it can draw, asked for, kept, shared and given back here, the same on the website and in the app.
//
//   a layer    setup.h: what it takes to draw at this quality (its materials, its pictures), then the struct that draws it. The host (the page: src/gfx/stageK.js; the app:
//              tools/native/app/sky.cpp) says which layers there are and what they are of; everything it makes is on its Kit's list (pen.h), which drops it
//   files      a compiled material, by its number (mats.h mat::x) and which of its twins; a picture (PICT). One store for all the layers: the first who asks has it fetched, the last to
//              let it go has it dropped. A layer holds what it takes (Hold), all of it asked for at once; one still coming when it is let go is dropped as it lands
//   asking     what is wanted is put in a list the host empties (wants) after any call that may ask. It answers each when it has it:
//                a material    room: where in the renderer's own record its bytes go, so that they are written once, from the file to there; then came
//                a picture     as pixels (the app: Android's decoder writes them): room, and came. Or where the browser has it decoded (an ImageBitmap): place, a texture it puts
//                              it straight into. A picture of one channel (R8) always comes as pixels
//                neither       lost: a layer without a material isn't made, one without a picture has a clear texel there; forgotten, so the next flight asks again
//              Materials are to be answered in the order they were asked for: the renderer draws equal things in the order their materials were made
//   names      outputs.h has the materials' and their parameters' names, by the numbers mats.h gives them, from the sources and each layer's OUTPUTS: the page and the app load by those
//   ids        the store's own are taken and given back through the pen, as a layer's are; so are the materials', which the page's own layers share (stageAsk, stageLet)
//   quality    view: a flight, the hangar or the tunnel is about to have its layers. From the tables (quality.h, made from src/gfx/quality.js) come the shadows, the passes on the whole
//              picture, the looks, which twins are drawn (twin), and what is warmed: each (material, variant) the layers there can draw on this map, at this quality, given the flight's
//              facts, is loaded, kept, and drawn once behind the loading screen. Another quality is another view: the layers are made again (a World's own are kept if it is), what both
//              draw with stays where it is. Within one view the switches (now) turn shadows and the passes off and on with nothing made again
//   where      one Stage a renderer, in the module that outlives the Worlds (works.cpp). The game's module may read it (one memory), and only that: what it allocates is its own
#pragma once
#include "pen.h"
#include "outputs.h"
#include "quality.h"
#include "skypics.h"
#include "facade.h"
#include "lamps.h"
namespace game {
namespace pic { enum : int { moon, day, lights, noise, puffs, puff, glow, ladder, tape, lots, signs, signs_text, dirt, classic, graffiti, alpine, tropical, water_alpine, water_tropical, water_graffiti, walls_low, walls_medium, walls_high, walls_ultra, ripples, cars, cars_half, cars_data, cars_data_half, trains, trains_half, trains_data, trains_more, trains_close, trains2, trains2_half, trains2_data, trains2_more, blob, grime, panels, soot, skin, tyre, stain, bubble, bubble_rough, bubble_glow, circuit_reg, circuit_livery, tunnel_sign, hangar_signs, hangar_hills,
  hangar_floor_1024, hangar_floor_2048, hangar_cladding_512, hangar_cladding_1024, hangar_door_512, hangar_door_1024, hangar_plate_256, hangar_plate_512, hangar_plywood_256, hangar_plywood_512, hangar_block_512, hangar_block_1024, hangar_apron_512, hangar_apron_1024, hangar_rubber_256, hangar_rubber_512, brushed, walkway, roundel, tempest, albatross, reg_n360, reg_n172, reg_kite, streets, track_d, track_n, track_m, tunnel, partgrit, raceway, raceway_half, raceway_data, raceway_more, grit, street, alpstreet, dirtbike, sportbike, COUNT }; }
// a picture: its file; how it is stored; flip: its bottom row first; late: a layer is made without it; layers: an array of so many, one under the other in the file, then one more whose red is how solid each texel of them is (none there: no picture at all); how it is read (its sharpness at a slant: as fine as the renderer and the quality have, up to slant, a power of 2)
struct Pic { const char* file; i32 format; u8 flip, late, slant; u32 read; u8 layers; };
static const Pic PICT[pic::COUNT] = {
  {"moon/moon_256.jpg", SRGBA8, 0, 1, 0, MIPS | aniso(2)}, {"earth/earth_day.jpg", SRGBA8, 1, 1, 3, MIPS | 1 << 4}, {"earth/earth_lights.jpg", RGBA8, 1, 1, 3, MIPS | 1 << 4}, {0, RGBA8, 0, 0, 0, MIPS | REPEAT}, {0, RGBA8, 0, 0, 0, MIPS}, // (no file: painted, skypics.h)
  {"pictures/puff.webp", SRGBA8, 0, 0, 0, MIPS}, {"pictures/glow.webp", RGBA8, 0, 0, 0, MIPS}, {"pictures/jet-ladder.webp", R8, 1, 0, 0, MIPS}, {"pictures/jet-tape.webp", R8, 1, 0, 0, MIPS},
  {"tex/lots_d.webp", SRGBA8, 0, 0, 0, MIPS | REPEAT, 4}, {"pictures/signs.webp", SRGBA8, 1, 0, 3, MIPS},
  {"pictures/signs-text.webp", RGBA8, 0, 0, 1, MIPS},
  {"pictures/stunt-dirt.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-classic.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-graffiti.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-alpine.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-tropical.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-water-alpine.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-water-tropical.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, {"pictures/stunt-water-graffiti.webp", SRGBA8, 1, 0, 3, MIPS | REPEAT}, // (a park's ground; its signs, a style each)
  {"walls/low", SRGBA8, 1}, {"walls/medium", SRGBA8, 1}, {"walls/high", SRGBA8, 1}, {"walls/ultra", SRGBA8, 1}, {0, RGBA8, 0, 0, 1, MIPS | REPEAT}, // (walls: a set each, facade.h; the river's ripples: painted)
  {"assets/traffic/atlas.webp", SRGBA8, 0, 0, 2, MIPS}, {"assets/traffic/atlas_half.webp", SRGBA8, 0, 0, 2, MIPS}, {"assets/traffic/data.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/data_half.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/trains.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/trains_half.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/trains_data.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/trains_more.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/trains_close.webp", RGBA8, 0, 0, 2, MIPS | REPEAT}, {"assets/traffic/trains2.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/trains2_half.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/trains2_data.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/trains2_more.webp", RGBA8, 0, 0, 2, MIPS}, {0, RGBA8, 0, 0, 0, MIPS}, // (the street's vehicles, half as big below High: tools/traffic/halves.py; the trains': tools/models/trains; the shadow under each: painted)
  {"pictures/grime.webp", RGBA8, 0, 0, 0, MIPS | REPEAT}, {"pictures/panels.webp", RGBA8, 0, 0, 1, MIPS | REPEAT}, {0, RGBA8, 0, 0, 0, MIPS},
  {"pictures/skin.webp", RGBA8}, {"pictures/tyre.webp", RGBA8}, {"pictures/soot.webp", RGBA8}, {"pictures/bubble-colour.webp", SRGBA8}, {"pictures/bubble-rough.webp", RGBA8}, {"pictures/bubble-glow.webp", SRGBA8}, {"pictures/reg-N172SW-light.webp", SRGBA8}, {"pictures/livery-kestrel.webp", SRGBA8},
  {"pictures/tunnel-sign.webp", SRGBA8, 1, 0, 2, MIPS}, {"pictures/hangar-signs.webp", SRGBA8, 1, 0, 3, MIPS}, {"pictures/hangar-hills.webp", SRGBA8, 1, 0, 0, MIPS | 1 << 4}, // (rooms.h)
  {"assets/hangar/floor_1024_c.webp", SRGBA8, 1, 1, 4, MIPS | REPEAT}, {"assets/hangar/floor_2048_c.webp", SRGBA8, 1, 1, 4, MIPS | REPEAT}, {"assets/hangar/cladding_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/cladding_1024_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT},
  {"assets/hangar/door_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/door_1024_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/plate_256_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/plate_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT},
  {"assets/hangar/plywood_256_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/plywood_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/block_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/block_1024_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT},
  {"assets/hangar/apron_512_w.webp", SRGBA8, 1, 1, 4, MIPS | REPEAT}, {"assets/hangar/apron_1024_w.webp", SRGBA8, 1, 1, 4, MIPS | REPEAT}, {"assets/hangar/rubber_256_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT}, {"assets/hangar/rubber_512_w.webp", SRGBA8, 1, 1, 2, MIPS | REPEAT},
  {"pictures/brushed.webp", RGBA8}, {"pictures/walkway.webp", SRGBA8}, {"pictures/roundel.webp", SRGBA8}, {"pictures/livery-tempest.webp", SRGBA8}, {"pictures/livery-albatross.webp", SRGBA8}, {"pictures/reg-N360SW-light.webp", SRGBA8}, {"pictures/reg-N172SW-dark.webp", SRGBA8}, {"pictures/reg-D-KITE-dark.webp", SRGBA8}, {0, R8, 0, 1, 1, MIPS},
  {"tex/track_d.webp", SRGBA8, 0, 0, 3, MIPS | REPEAT, 4}, {"tex/track_n.webp", RGBA8, 0, 0, 1, MIPS | REPEAT, 4}, {"tex/track_m.webp", RGBA8, 0, 0, 3, MIPS | REPEAT}, {"tex/tunnel.webp", SRGBA8, 0, 0, 3, MIPS | REPEAT, 3}, {"tex/partgrit.webp", SRGBA8, 0, 0, 2, MIPS | REPEAT, 5},
  {"assets/traffic/raceway.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/raceway_half.webp", SRGBA8, 0, 0, 3, MIPS}, {"assets/traffic/raceway_data.webp", RGBA8, 0, 0, 2, MIPS}, {"assets/traffic/raceway_more.webp", RGBA8, 0, 0, 2, MIPS}, {"tex/streetgrit.webp", RGBA8, 0, 0, 3, MIPS | REPEAT}, {"tex/street.webp", SRGBA8, 0, 0, 2, MIPS}, {"tex/alpstreet.webp", SRGBA8, 0, 0, 2, MIPS}, {"pictures/livery-dirtbike.webp", SRGBA8}, {"pictures/livery-sportbike.webp", SRGBA8}}; // (the race circuit's: tools/bake/track_pictures.py; its buildings': tools/models/raceway.)
// (a painted body's: how rough, its seams and rivets; a scorch mark: painted; then what the plane in the circuit wears: rigs.h, which says how each is read; the hangar's; the last line, what is parked and moored: standing.h, read as the rigs' are; and a city's streets by night: empty, the city fills it, lamps.h; what wear leaves on its sidewalks and roads: tools/bake/streetgrit.py)
// (a city's lots: four pavings, and the growth's light and dark over them: tools/gfx/bake_lots.py)
enum { R_MAT = 0x0120, R_MAT_PARAM, R_MAT_DROP = 0x0123, R_MAT_WARM, R_SHADOWS = 0x0250, R_POST };
enum { SHADOW_TWIN = mat::COUNT, GLOW_TWIN = mat::COUNT * 2, PICTURES = mat::COUNT * 3, FILES = PICTURES + pic::COUNT }; // (a file's number: a material's, + which twin; a picture's after them)
enum { W_PLAIN = 1, W_SKINNED = 2, W_SHADOW = 4, W_CASTER = 8, W_CASTER_SKINNED = 16 };
struct Kept { u32 id; i32 users; u8 state, warm, due, pinned; i32 pace; }; // (warm: the variants asked to be warmed so far; due: those still to be, once it is here; pinned: kept as long as the page)
enum { MOST_FILES = 64 }; struct Hold { i32 layer, n, more; i32 f[MOST_FILES]; }; // (more: a picture its asker chose, -1: none)
struct SkyTable; struct Weather;

struct Stage : Kit {
  enum { NOT, ASKED, HERE, LOST }; enum { OTHER, FLIGHT, HANGAR };
  // as the host writes it. what: which view; tier (-1 none), map (outputs.h MAP; -1 another, -2 none); sun: what its light gives level ground; the switches; the game's own numbers for the grade (graded: there are some) and the bloom; pace: how many are warmed a frame (-1: none is); slant: the renderer's sharpest, a power of 2
  struct In { double what, tier, map, sun, shadows, post, smooth, graded, saturation, contrast, warmth, bloom, threshold, pace, slant; } in;
  // as it reads it. Whether there are shadows here at all, and now; the same of the passes; which effects on the whole picture; the numbers quality.js keeps (SHADE, LOOK, GROUND_LOOK, HDR, PTS); what is being warmed; asked: how many files are in the list; busy: warmed ones still to come
  struct Out { double shadowed, shadows, posted, post, screen, shadeOn, fill, lookOn, env, glass, pave, hemi, envK, hdrOn, gain, threshold, pts, outputs, programs, asked, busy, film; } out;
  i8 fact[fact::COUNT]; // (0, 1; 2: nobody said, which holds either way)
  Kept k[FILES]; Row<i32> want, seen, given; const quality::Shadows* sh; const quality::Post* pp; bool sunUp, posting; i32 tier; u32 posted[12]; Row<SkyTable*> tables; facade::Sheet wall[quality::TIERS];
  u8* px; i32 pw, ph;
  struct Streets { i32 in; float at[4]; } streets; // (how many pieces of the lit streets are in, lamps.h; where they lie: a corner, 1 / across, 1 / down)
  u32 lit() const { return streets.in == Lamps::PIECES ? pic(pic::streets) : 0; } // (their picture, once it is whole)

  // ---- files
  const Kept& file(int f) const { return k[f]; }
  static int levelsOf(int w, int h) { return Kit::levels(w > h ? w : h); }
  void ask(int f) { Kept& q = k[f]; q.users++; if (q.state != NOT) return; q.state = ASKED; if (f >= PICTURES && !PICT[f - PICTURES].file) paint(f); else { want.push(f); out.asked = want.n; } }
  void let(int f) { Kept& q = k[f]; if (--q.users > 0) return; q.users = 0; if (q.state == ASKED) return; if (wallsOf(f) >= 0) bare(f); else if (q.id) drop(f < PICTURES ? MATERIAL : TEX, q.id); q.id = 0; q.state = NOT; q.warm = q.due = 0; if (f == PICTURES + pic::streets) streets.in = 0; }
  bool landed(int f) { Kept& q = k[f]; if (q.state != ASKED) return false; if (q.users) return true; q.state = NOT; return false; } // (nobody waits for it any more)
  // where n bytes of a material go, or a picture's w x h pixels (red, green, blue, how solid); 0: not wanted now
  u8* room(int f, int w, int h) {
    px = 0; if (!landed(f)) return 0; Kept& q = k[f];
    if (f < PICTURES) { q.id = own(MATERIAL); u32* p = PEN.t.rec(R_MAT | (u32)(-w & 3) << 16, 1 + (w + 3) / 4); p[0] = q.id; if (w) p[(w + 3) / 4] = 0; return (u8*)(p + 1); }
    const Pic& P = PICT[f - PICTURES]; pw = w; ph = h; if (P.layers) return px = azero<u8>(w * (h > w * (P.layers + 1) ? h : w * (P.layers + 1)) * 4); /* (one too short: what isn't there is nothing) */ q.id = texture(w, h, P.format, levelsOf(w, h)); if (P.format == R8) return px = anew<u8>(w * h * 4);
    u32* p = PEN.t.rec(R_TEX_DATA, 9 + w * h); p[0] = q.id; p[1] = p[2] = p[3] = p[4] = 0; p[5] = (u32)w; p[6] = (u32)h; p[7] = 1; p[8] = (u32)(w * h * 4); n[B_TEX] += w * h * 4; return px = (u8*)(p + 9);
  }
  // it is in the room it was given
  void came(int f) {
    Kept& q = k[f]; q.state = HERE;
    if (f >= PICTURES) { const Pic& P = PICT[f - PICTURES]; const u32 row = (u32)pw * 4; if (P.layers) { stack(q, P.layers); px = 0; return; }
      if (P.format == R8) { u8* o = anew<u8>(pw * ph); for (int y = 0; y < ph; y++) { const u8* s = px + (u32)(P.flip ? ph - 1 - y : y) * row; for (int x = 0; x < pw; x++) o[y * pw + x] = s[x * 4]; } texels(q.id, pw, ph, o, (u32)(pw * ph)); }
      else if (P.flip) { u8* t = anew<u8>((int)row); for (int y = 0; y < ph / 2; y++) { u8 *a = px + (u32)y * row, *b = px + (u32)(ph - 1 - y) * row; memcpy(t, a, row); memcpy(a, b, row); memcpy(b, t, row); } }
      if (levelsOf(pw, ph) > 1) mips(q.id); px = 0; return; }
    const int m = f % mat::COUNT, at = outputs::PAR_AT[outputs::SOURCE[m]]; for (int i = 0; i < 64; i++) if (outputs::HAS[m] >> i & 1) { const char* s = outputs::PAR[at + i]; int z = 0; for (; s[z]; z++) __asm__ volatile(""); /* (else it becomes a call to strlen, which there is none of here) */ u32* p = PEN.t.rec(R_MAT_PARAM, 3 + (z + 3) / 4); p[0] = q.id; p[1] = (u32)i; p[2] = (u32)z; p[2 + (z + 3) / 4] = 0; memcpy(p + 3, s, (u32)z); }
    if (q.pinned) out.busy--; if (q.due) { warmed(q.id, q.due, q.pace); q.due = 0; }
  }
  // the pictures one under the other, `m` of them, to an array's layers; the one after them how solid they are (stored encoded, as a picture is; in the texture it is linear)
  void stack(Kept& q, int m) {
    const int s = pw, one = s * s * 4; u8 T[256]; for (int i = 0; i < 256; i++) { const double x = i / 255.0; T[i] = (u8)jround(255 * (x <= 0.04045 ? x / 12.92 : fpow((x + 0.055) / 1.055, 2.4))); } const u8* a = px + one * m; for (int l = 0; l < m; l++) for (int i = 0; i < one; i += 4) px[l * one + i + 3] = T[a[i]];
    q.id = own(TEX); u32* p = PEN.t.rec(R_TEX, 5); p[0] = q.id; p[1] = p[2] = (u32)s; p[3] = (u32)m; p[4] = (u32)PICT[&q - k - PICTURES].format | 1 << 8 | (u32)levels(s) << 16; n[N_TEXTURES]++;
    for (int l = 0; l < m; l++) { u32* d = PEN.with(R_TEX_DATA, 9, px + l * one, (u32)one); d[0] = q.id; d[1] = d[2] = d[3] = 0; d[4] = (u32)l; d[5] = d[6] = (u32)s; d[7] = 1; d[8] = (u32)one; n[B_TEX] += one; } if (levels(s) > 1) mips(q.id);
  }
  // a texture for the host to put a picture straight into (then its smaller levels: mips)
  u32 place(int f, int w, int h) { if (!landed(f)) return 0; Kept& q = k[f]; q.state = HERE; return q.id = texture(w, h, PICT[f - PICTURES].format, levelsOf(w, h), 2); }
  // the building walls of a quality (facade.h): their textures, for the host to put what it has baked into: a cell px texels, the lean ones' layers n, in so many levels. The full walls' relief is baked into the lean ones
  static int wallsOf(int f) { const int t = f - PICTURES - pic::walls_low; return t >= 0 && t < quality::TIERS ? t : -1; }
  facade::Sheet* walls(int f, int px, int n, int levels, int format) { // (px: a cell of the whole pictures; n: of the lean walls' layers, kept in that format)
    if (!landed(f)) return 0; Kept& q = k[f]; q.state = HERE; facade::Sheet& W = wall[wallsOf(f)]; memset((void*)&W, 0, sizeof W); u32* p = W.pic; const int w = px * cells::ACROSS, h = px * cells::DOWN, m = levelsOf(w, h); using X = Walled;
    p[X::COLOURS] = texture(w, h, SRGBA8, m); p[X::DATA] = texture(w, h, RGBA8, m); if (wallsOf(f) >= quality::HIGH) p[X::SOLID] = texture(w, h, SRGBA8, m); p[X::MEAN] = texture(cells::CELLS, cells::MEANS, RGBA8); p[X::HOLES] = texture(1 + HOLES, SLOTS, RGBA32F); p[X::FACADES] = texture(2, cells::PROGRAMS, RGBA32F); p[X::CODES] = texture(cells::CELLS, 2, RGBA32F); p[X::LCODES] = texture(cells::CELLS, 2, RGBA32F);
    q.id = p[X::LEAN] = own(TEX); u32* r = PEN.t.rec(R_TEX, 5); r[0] = q.id; r[1] = r[2] = (u32)n; r[3] = cells::LAYERS; r[4] = (u32)format | 1 << 8 | (u32)levels << 16; this->n[N_TEXTURES]++; return &W;
  }
  void bare(int f) { for (u32& t : wall[wallsOf(f)].pic) { if (t) drop(TEX, t); t = 0; } }
  void lost(int f) { if (!landed(f)) return; Kept& q = k[f]; if (f >= PICTURES && wallsOf(f) < 0) { q.state = LOST; q.id = PICT[f - PICTURES].layers ? 0 : clear(PICT[f - PICTURES].format); return; } q.state = NOT; if (q.pinned) { q.pinned = q.warm = q.due = 0; q.users--; out.busy--; } } // (whoever holds it lets it go as if it were here: let)
  u32 clear(int format) { if (format != R8) format = RGBA8; const u32 t = texture(1, 1, format); texels(t, 1, 1, azero<u8>(4), format == R8 ? 1 : 4); return t; }
  void paint(int f) { Kept& q = k[f]; if (f - PICTURES == pic::streets) { q.id = texture(Lamps::W, Lamps::H, R8, levels(Lamps::H)); q.state = HERE; memset(&streets, 0, sizeof streets); return; } const int s = f - PICTURES == pic::ripples || f - PICTURES == pic::soot ? 128 : 256; if (f - PICTURES == pic::blob) { const int w = 64, h = 128; u8* o = anew<u8>(w * h * 4); skypics::blob(o, w, h); q.id = texture(w, h, RGBA8, levelsOf(w, h)); texels(q.id, w, h, o, (u32)(w * h * 4)); mips(q.id); q.state = HERE; return; } u8* o = anew<u8>(s * s * 4); if (f - PICTURES == pic::puffs) skypics::puffs(o); else if (f - PICTURES == pic::ripples) skypics::ripples(o); else if (f - PICTURES == pic::soot) skypics::soot(o, s); else skypics::noise(o); q.id = texture(s, s, RGBA8, levels(s)); texels(q.id, s, s, o, (u32)(s * s * 4)); mips(q.id); q.state = HERE; }
  // a picture as a layer binds it
  u32 pic(int p) const { return k[PICTURES + p].id; }
  bool has(int p) const { return k[PICTURES + p].state == HERE; }
  u32 read(int p) const { const Pic& P = PICT[p]; int s = in.slant < P.slant ? (int)in.slant : P.slant; if (spared() && s > 1) s = 1; return P.read | aniso(s); }

  bool spared() const { return (int)in.tier == quality::LOW && (int)in.what != HANGAR; } // (Low, but for the hangar: src/aniso.js LOW_ANISO)
  int sharp() const { return spared() && in.slant > 1 ? 1 : (int)in.slant; } // (the most a picture is sharpened at a slant here, a power of 2)

  // ---- what a layer takes (setup.h), held for as long as it is there. -> 1 all of it is here, 0 not yet, -1 it can't be made
  Hold* hold(int layer, const int* f, int n, int more = -1) { Hold* h = (Hold*)halloc(sizeof(Hold)); h->layer = layer; h->n = n; h->more = more; for (int i = 0; i < n; i++) ask(h->f[i] = f[i]); return h; }
  int ready(const Hold& h) const { int r = 1; for (int i = 0; i < h.n; i++) { const int f = h.f[i], s = k[f].state; if (f >= PICTURES && PICT[f - PICTURES].late) continue; if (s == ASKED) r = 0; else if (s == NOT) return -1; } return r; }
  void letAll(Hold* h) { for (int i = 0; i < h->n; i++) let(h->f[i]); hfree(h); }
  // a layer's struct told its materials, twins as they are drawn here (one it takes both ways: the first asked for)
  void wear(Kit& K, const Hold& h) const { for (int i = h.n - 1; i >= 0; i--) if (h.f[i] < PICTURES) K.mat[h.f[i] % mat::COUNT] = k[h.f[i]].id; }

  // ---- quality
  int twin(int m) const { return sh && outputs::TWINS[m] & 1 ? m + SHADOW_TWIN : pp && pp->bloom && outputs::TWINS[m] & 2 ? m + GLOW_TWIN : m; }
  bool casts(int layer) const { return sh && quality::CASTS[layer] >> (int)in.tier & 1; }
  bool drawable(const outputs::Out& o) const {
    if (in.map > -2 && o.maps != 255 && (in.map < 0 || !(o.maps >> (int)in.map & 1))) return false; if (in.tier >= 0 && o.tiers != 255 && !(o.tiers >> (int)in.tier & 1)) return false;
    for (const int q : o.need) if (q) { const int v = fact[q < 0 ? -q : q]; if (v != 2 && v != (q > 0)) return false; } return true;
  }
  // the program an output is warmed as: its twin's if that is drawn in its place (with the shadows, while they are on), and the depth's of what throws one
  int program(int layer, const outputs::Out& o, int& bits) const {
    const int f = o.mat + o.twin * mat::COUNT; bits = o.variants; if (o.how & outputs::OWN || o.twin) { if (o.how & outputs::OWN || !sh) return f; } const int t = o.twin ? f : twin(o.mat); if (!sh) return t;
    if (t >= SHADOW_TWIN && t < GLOW_TWIN && !o.twin) bits = (out.shadows ? W_SHADOW : W_PLAIN) | (bits & W_SKINNED);
    if (out.shadows && (casts(layer) || o.how & outputs::NEAR)) bits |= (o.variants & W_PLAIN ? W_CASTER : 0) | (o.variants & W_SKINNED ? W_CASTER_SKINNED : 0); return t;
  }
  static void warmed(u32 id, int bits, int pace) { u32* p = PEN.t.rec(R_MAT_WARM, 4); p[0] = 1; p[1] = (u32)pace; p[2] = id; p[3] = (u32)bits; }
  void warm(int f, int bits, int pace) {
    Kept& q = k[f]; const int add = bits & ~q.warm; if (!add || in.pace < 0) return; q.warm |= (u8)add; if (!q.pinned) { q.pinned = 1; if (q.state != HERE) out.busy++; ask(f); }
    if (q.state == HERE) warmed(q.id, add, pace); else { q.due |= (u8)add; q.pace = pace; }
  }
  // everything the layers of this view (seen) can draw
  void warmAll(int pace) {
    static u8 bits[PICTURES]; Row<i32>& L = given; L.n = 0; memset(bits, 0, sizeof bits);
    for (int i = 0; i < seen.n; i++) for (int a = outputs::FROM[seen.p[i]], b = outputs::FROM[seen.p[i] + 1]; a < b; a++) { const outputs::Out& o = outputs::OUT[a]; if (o.how & outputs::COLD || !drawable(o)) continue; int v; const int f = program(seen.p[i], o, v); if (!bits[f]) L.push(f); bits[f] |= (u8)v; }
    out.outputs = L.n; out.programs = 0; for (int i = 0; i < L.n; i++) { out.programs += __builtin_popcount(bits[L.p[i]]); warm(L.p[i], bits[L.p[i]], pace); } L.n = 0;
  }
  // the layers are about to be made: L, those of this view, as they are drawn
  void view(const i32* L, int m) {
    using namespace quality; const int t = tier = (int)in.tier; const bool flight = (int)in.what == FLIGHT, any = t >= 0; seen.n = 0; for (int i = 0; i < m; i++) if (L[i] > 0) seen.push(L[i]);
    sh = flight && any && SHADOWS[t].on ? SHADOWS + t : 0; out.shadowed = sh != 0; if (sh) sunUp = in.sun >= NIGHT_SUN; if (sh) { out.shadeOn = 1; out.fill = sh->fillKeep; } else out.fill = 0; shadows(); // (a night's start draws no shadows)
    const quality::Looks l = flight && any ? LOOKS[t] : quality::Looks{}; if (l.on) out.lookOn = 1; out.env = l.env; out.glass = l.glass; const Grounds g = flight && any ? GROUNDS[t] : Grounds{0, 1, 1}; out.film = flight && any && !POST[t].on; out.pave = g.pave; out.hemi = g.hemi; out.envK = g.env; out.screen = flight && any ? SCREEN[t] : 0;
    pp = (flight || (int)in.what == HANGAR) && any && POST[t].on ? POST + t : 0; out.posted = pp != 0; post(); warmAll((int)in.pace);
  }
  // the switches, the sun or the grade are others: what follows from it, at once
  void now() { if (sh) { const bool up = in.sun >= quality::NIGHT_SUN * (sunUp ? 0.7 : 1.3); const double was = out.shadows; sunUp = up; shadows(); if (out.shadows != was) warmAll(256); } if (pp) post(); if ((int)in.tier != tier) { tier = (int)in.tier; warmAll((int)in.pace); } } // (the hangar's quality changed with its layers kept: what they draw at the new one; and all of the other state's programs in the one frame it begins in)
  void shadows() {
    const bool on = sh && in.shadows != 0 && sunUp; if (on == (out.shadows != 0)) return; out.shadows = on; static const quality::Shadows OFF = {0, 1024, 1}; const quality::Shadows& s = sh ? *sh : OFF;
    u32* p = PEN.t.rec(R_SHADOWS, 12); p[0] = on; p[1] = (u32)s.mapSize; p[2] = (u32)s.cascades; p[3] = 0; const float v[8] = {(float)s.far, (float)s.nearHint, (float)s.farHint, (float)s.constantBias, (float)s.normalBias, (float)s.splits[0], (float)s.splits[1], (float)s.splits[2]}; memcpy(p + 4, v, 32);
  }
  static double near_(double v, double k) { return jround(v * k) / k; }
  void post() {
    using namespace quality; const bool on = pp && in.post != 0, bloom = on && pp->bloom; out.pts = on && in.smooth != 0 ? PTS_FXAA : 1; out.post = on;
    if (pp && pp->bloom) { out.hdrOn = 1; out.gain = bloom ? HDR_GAIN : 0; out.threshold = near_(in.threshold, 10); } else out.gain = 0;
    struct { u32 a[4]; float b[8]; } r = {{0, 0, 0, 0}, {0.1f, 1, 1, 0, 0, 0.5f, 0.5f, 0}}; // (the bloom's strength; the grade: saturation, contrast, warmth; the vignette)
    if (on) { r.a[0] = 1 | (in.smooth != 0 ? 2 : 0) | (bloom ? 4 | (pp->threshold ? 8 : 0) | (pp->add ? 16 : 0) : 0); if (bloom) { r.a[2] = (u32)pp->levels; r.b[0] = (float)near_(lo(1, in.bloom * BLOOM_K), 100); } const bool g = in.graded != 0; r.b[1] = (float)(g ? near_(in.saturation, 100) : 1.12); r.b[2] = (float)(g ? near_(in.contrast, 100) : 1.06); r.b[3] = (float)(g ? near_(in.warmth, 50) : 0); if (pp->vignette) { r.b[4] = (float)pp->midPoint; r.b[5] = (float)pp->roundness; r.b[6] = (float)pp->feather; } }
    if (posting ? !differ(&r, posted, 12) : !on) return; posting = true; memcpy(posted, &r, 48); memcpy(PEN.t.rec(R_POST, 12), &r, 48); // (never on: nothing to turn off)
  }
  // a layer of the page's own wants a material: -> its file, taken; -1: not in its OUTPUTS (sure: all the same). It is warmed if this flight can draw it
  int take(int layer, int m, bool twins, bool sure) {
    const int no = m % mat::COUNT, tw = m / mat::COUNT; const outputs::Out *all = 0, *now_ = 0; if (layer) for (int a = outputs::FROM[layer], b = outputs::FROM[layer + 1]; a < b; a++) { const outputs::Out& o = outputs::OUT[a]; if (o.mat != no || o.twin != tw) continue; all = &o; if (!now_ && drawable(o)) now_ = &o; }
    if (!all) { if (layer && !sure) return -1; warm(m, W_PLAIN, (int)in.pace); } else if (now_ && !(now_->how & outputs::COLD)) { int v; const int f = program(layer, *now_, v); warm(f, v, (int)in.pace); }
    const int f = twins && !tw ? twin(no) : m; ask(f); return f;
  }
};
// ---- what the host calls. After any of these the records it left are on the pen's tape (penTape), and out.asked says whether files are wanted
EX(stageNew) Stage* stageNew() { Stage* S = (Stage*)halloc(sizeof(Stage)); memset((void*)S, 0, sizeof *S); S->bits = 1; S->in.tier = -1; S->in.map = -2; S->out.hemi = S->out.envK = S->out.pts = 1; S->out.threshold = 4; memset(S->fact, 2, sizeof S->fact); return S; }
EX(stageFree) void stageFree(Stage* S) { hfree(S->want.p); hfree(S->seen.p); hfree(S->given.p); hfree(S->tables.p); S->free(); hfree(S); }
EX(stageIn) double* stageIn(Stage* S) { return (double*)&S->in; } // (Stage::In, then Out)
EX(stageFacts) i8* stageFacts(Stage* S) { return S->fact; }
EX(stageKept) const Kept* stageKept(const Stage* S) { return S->k; }
// a name by number: what 0 a layer, 1 a fact, 2 a map, 3 a picture's file, 4 a material; 0 past the last
EX(stageName) const char* stageName(int what, int i) { static const int N[5] = {lays::COUNT, fact::COUNT, sizeof(outputs::MAPS) / sizeof(char*), pic::COUNT, mat::COUNT}; if (i >= N[what]) return 0; const char* s = what == 0 ? outputs::LAYER[i] : what == 1 ? outputs::FACT[i] : what == 2 ? outputs::MAPS[i] : what == 3 ? PICT[i].file : outputs::NAME[i]; return s || what == 2 ? s : ""; }
EX(stageView) void stageView(Stage* S, const i32* L, int n) { S->begin(); S->view(L, n); S->end(); }
EX(stageNow) void stageNow(Stage* S) { S->begin(); S->now(); S->end(); }
EX(stageAsk) int stageAsk(Stage* S, int layer, int m, int twins, int sure) { S->begin(); return S->take(layer, m, twins != 0, sure != 0); }
EX(stageLet) void stageLet(Stage* S, int f) { S->begin(); S->let(f); }
EX(stageCasts) int stageCasts(const Stage* S, int layer) { return S->casts(layer); } // (whether what it draws throws a shadow here)
// what is wanted, how many first; the list begins again
EX(stageWants) const i32* stageWants(Stage* S) { S->given.n = 0; S->given.push(S->want.n); for (int i = 0; i < S->want.n; i++) S->given.push(S->want.p[i]); S->want.n = 0; S->out.asked = 0; return S->given.p; }
EX(stageRoom) u8* stageRoom(Stage* S, int f, int w, int h) { S->begin(); return S->room(f, w, h); }
EX(stageCame) u32 stageCame(Stage* S, int f) { S->came(f); return S->k[f].id; }
// the building walls of a quality, baked by the host from what is stored: their textures (0: nobody wants them now), by walls.h Pic, for it to fill; after them where the cells' averages go. And the ways a wall is put together, 16 bytes each, as whoever adds one writes them
EX(stageWalls) u32* stageWalls(Stage* S, int f, int px, int n, int levels, int format) { S->begin(); facade::Sheet* W = S->walls(f, px, n, levels, format); return W ? W->pic : 0; }
EX(stagePlace) u32 stagePlace(Stage* S, int f, int w, int h) { S->begin(); return S->place(f, w, h); }
EX(stageLost) void stageLost(Stage* S, int f) { S->begin(); S->lost(f); }
EX(stageReady) int stageReady(const Stage* S, const Hold* h) { return S->ready(*h); }
}

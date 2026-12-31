// The engine voices and the sound clips, by number: what the physics (play.h: how long till an engine catches) and the mixer (sound.h) both go by.
#pragma once
namespace game {
enum { EV_PISTON, EV_RADIAL, EV_TURBOPROP, EV_ELECTRIC, EV_JET, EV_FAN, EV_ROCKET, EV_ROTOR, EV_DIRTBIKE, EV_SPORTBIKE, EV_V8, EV_OUTBOARD, EV_INBOARD, EV_JETSKI, EV_KINDS, EV_MOTOR = EV_DIRTBIKE }; // (src/soundClips.js VOICES)
// every clip the game's sounds name (src/soundClips.js CLIPS: the same list in the same order). The first thirty-one are the living world's (heard.h Heard::AIRPORT ...)
#define CLIPS_(X) X(amb_airport) X(amb_town) X(amb_city) X(wind_high) X(wind_storm) X(amb_cowbells) X(rain_canopy) X(veh_road) X(amb_waterfall) X(amb_river) X(bird_flock) X(bird_gull) X(bird_crow) X(siren_1) X(siren_2) X(train_horn) X(train_roll) \
  X(w_piston_idle) X(w_piston_high) X(w_radial_idle) X(w_radial_high) X(w_turbo_idle) X(w_turbo_high) X(w_jet_idle) X(w_jet_high) X(w_fan_idle) X(w_fan_high) X(w_rocket_idle) X(w_rocket_high) X(w_rotor_idle) X(w_rotor_high) \
  X(eng_piston_1) X(eng_piston_2) X(eng_piston_3) X(eng_piston_in) X(eng_radial_1) X(eng_radial_2) X(eng_radial_3) X(eng_radial_4) X(eng_turboprop_1) X(eng_turboprop_2) X(eng_turboprop_in1) X(eng_turboprop_in2) X(eng_jet_1) X(eng_jet_2) X(eng_jet_3) X(eng_jet_ab) X(eng_fan_1) X(eng_fan_2) X(eng_fan_cabin) X(eng_rocket) X(eng_rotor_1) X(eng_rotor_cabin) \
  X(eng_dirtbike_1) X(eng_dirtbike_2) X(eng_dirtbike_3) X(eng_dirtbike_4) X(eng_dirtbike_5) X(eng_sportbike_1) X(eng_sportbike_2) X(eng_sportbike_3) X(eng_sportbike_4) X(eng_sportbike_5) X(eng_v8_1) X(eng_v8_2) X(eng_v8_3) X(eng_v8_4) X(eng_outboard_1) X(eng_outboard_2) X(eng_outboard_3) X(eng_inboard_1) X(eng_inboard_2) X(eng_inboard_3) X(eng_jetski_1) X(eng_jetski_2) X(eng_jetski_3) X(eng_jetski_4) \
  X(eng_start_piston) X(eng_spool) X(eng_start_jet) X(eng_stop_piston) X(eng_stop_jet) \
  X(wind_ext) X(wind_cockpit) X(roll_runway) X(roll_grass) X(roll_dirt) X(roll_snow) X(water_taxi) X(float_slap) X(rain) X(amb_sea) X(amb_lake) X(amb_night) X(amb_day) X(fire_loop) X(rattle_loop) \
  X(bump_1) X(bump_2) X(bump_3) X(groan) X(creak_1) X(creak_2) X(creak_3) X(bld_wood) X(crash_metal) X(bld_crumble) X(debris_big) X(bld_glass_1) X(bld_glass_2) X(debris_small) X(bld_settle) X(bld_collapse) X(bld_collapse_big) X(sonic_rumble) \
  X(tyre_chirp) X(splash) X(glass) X(explosion) X(boom) X(thunder_1) X(thunder_2) X(thunder_3) X(bird_strike) X(sw_gear) X(gear_motor) X(sw_flaps) \
  X(skid_tar) X(skid_loose) X(scrape) X(buffet) X(flap) X(water_fast) X(amb_city_high) X(tyre_chirp_2) X(tyre_chirp_3) X(crash_small_1) X(crash_small_2) X(crash_small_3) X(crash_big_2) X(crash_big_3) X(explosion_2) X(explosion_3) X(splash_2) X(splash_3) X(splash_small_1) X(splash_small_2) X(exhaust_1) X(exhaust_2) X(exhaust_3) X(exhaust_pop) X(bird_song_1) X(bird_song_2) X(bird_song_3) X(bird_song_4) X(step_hard_1) X(step_hard_2) X(step_hard_3) X(step_grass_1) X(step_grass_2) X(step_grass_3) X(step_grit_1) X(step_grit_2) X(step_grit_3) X(step_snow_1) X(step_snow_2) X(step_snow_3) \
  X(ms_chime) X(ms_beep) X(ms_go) X(ms_fanfare) X(ms_fail) X(ms_record) X(vo_checkpoint) X(vo_three) X(vo_two) X(vo_one) X(vo_go) X(vo_complete) X(vo_aww) X(vo_record) X(vo_pullup) X(vo_stall) X(vo_sinkrate) X(vo_gear) X(vo_bank) X(vo_rotate) X(vo_posrate) X(vo_smooth) X(vo_firm) X(vo_100) X(vo_50) X(vo_40) X(vo_30) X(vo_20) X(vo_10)
#define CLIP_ENUM_(n) SC_##n,
enum { CLIPS_(CLIP_ENUM_) SC_CLIPS, SC_NONE = -1 };
static_assert(SC_CLIPS <= 240); // (border/sound.h has: 10 words of 24 bits)
// Start and shutdown, s from the start: `catches`: the engine fires (the throttle waits till 0.6 s after), from..to: the running voice fades in over it. The clips are recordings (tools/sfx:
// Cessna start and stop, a J79's start cart); radials share the Cessna's, played slower, with a few coughs more. fade: how long the running voice takes to wind out under the stop clip.
// has 0: no sequence (rockets, electric motors: at once). Cars, bikes and boats have no recording: a synthesized starter. (tools/test/soundk.js holds these against the clips' lengths)
struct EngSeq { int has, prop, clip, stop; double rate, gain, catches, from, to, stopGain, fade, stopDur; int coughs; };
static constexpr EngSeq ENG_SEQ[EV_KINDS] = {
  {1, 1, SC_eng_start_piston, SC_eng_stop_piston, 1, 1.1, 1.7, 1.9, 3.4, 0.4, 0.6, 5.8, 0},
  {1, 1, SC_eng_start_piston, SC_eng_stop_piston, 0.82, 0.9, 2.1, 2.3, 4.3, 0.4, 0.8, 7, 1},
  {1, 0, SC_eng_spool, SC_eng_stop_jet, 1.1, 0.6, 2.6, 2.4, 4.2, 0.5, 2.5, 8, 0},
  {},
  {1, 0, SC_eng_start_jet, SC_eng_stop_jet, 1, 0.4, 3.0, 3.2, 5.2, 0.45, 3, 9, 0},
  {1, 0, SC_eng_start_jet, SC_eng_stop_jet, 0.9, 0.4, 3.3, 3.6, 5.8, 0.45, 3.5, 10, 0},
  {},
  {1, 0, SC_eng_spool, SC_eng_stop_jet, 1, 0.6, 2.8, 0.8, 4.2, 0.5, 2.5, 8, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.45, 0.45, 0.9, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
};
// Each kind's recordings: pieces of one engine (or of a few much alike) at different revs, the slowest first. Each: its clip, where along n it is itself, and its rate at n = 0 and n = 1.
// n: 0..1, how fast it turns: a propeller's, rotor's or motor's revs from rpm0 to rpm1, a turbine's by its spool (rpm1 0). Between two pieces one fades into the other.
//   in step   (PIECE) every piece is a whole number of engine cycles long and starts where one starts (tools/sfx/engines.py); played at (cycles a second wanted / its own) from the same moment on, two
//             pieces have their pulses on top of each other all the time, so a fade is one engine whose tone changes, not two engines. hz: its own cycles a second (assets/sfx/index.json); h0, h1: wanted at n = 0 and 1
//   loose     a turbine's: noise and whine with no beat to keep
// out: from outside; in: from the cockpit (none: the outside's, muffled; cabin: how loud it is against the outside's); ab: the afterburner. shut: how much duller and quieter with the throttle closed (0: not at all); rough: how unevenly it runs (a recording made steady and gone round is too even to be true)
struct EngLayer { int clip; double at, a, b; };
struct EngRec { double level, cabin, rpm0, rpm1, shut, rough; int step; EngLayer out[5], in[2], ab; };
enum { ENG_OUT = 5, ENG_IN = 2, ENG_LAYERS = 8 };
static constexpr EngLayer PIECE(int clip, double hz, double h0, double h1) { return {clip, (hz - h0) / (h1 - h0), h0 / hz, h1 / hz}; }
#define NO_LAY {SC_NONE, 0, 0, 0}
static constexpr EngRec ENG_REC[EV_KINDS] = { // (hz as in assets/sfx/index.json: tools/test/soundk.js)
  {3.6, 1.1, 700, 2700, 0.35, 1, 1, {PIECE(SC_eng_piston_1, 18.2532, 14, 48), PIECE(SC_eng_piston_2, 32.3882, 14, 48), PIECE(SC_eng_piston_3, 50.4202, 14, 48), NO_LAY, NO_LAY}, {PIECE(SC_eng_piston_in, 42.0629, 14, 48), NO_LAY}, NO_LAY},
  {3.6, 1, 600, 2600, 0.35, 1.5, 1, {PIECE(SC_eng_radial_1, 9.3536, 6.4, 17.2), PIECE(SC_eng_radial_2, 13.058, 6.4, 17.2), PIECE(SC_eng_radial_3, 14.4454, 6.4, 17.2), PIECE(SC_eng_radial_4, 16.9916, 6.4, 17.2), NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {6, 1.1, 1000, 2000, 0.8, 0.3, 1, {PIECE(SC_eng_turboprop_1, 16.3431, 15.8, 28), PIECE(SC_eng_turboprop_2, 26.7658, 15.8, 28), NO_LAY, NO_LAY, NO_LAY}, {PIECE(SC_eng_turboprop_in1, 15.411, 13, 20.6), PIECE(SC_eng_turboprop_in2, 20.0514, 13, 20.6)}, NO_LAY},
  {0, 1, 0, 0, 0, 0, 0, {NO_LAY, NO_LAY, NO_LAY, NO_LAY, NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {2.4, 1, 0, 0, 0, 0, 0, {{SC_eng_jet_1, 0.08, 0.9, 1.35}, {SC_eng_jet_2, 0.5, 0.85, 1.12}, {SC_eng_jet_3, 0.95, 0.85, 1.02}, NO_LAY, NO_LAY}, {NO_LAY, NO_LAY}, {SC_eng_jet_ab, 0, 0.95, 1.05}},
  {2.2, 1, 0, 0, 0, 0, 0, {{SC_eng_fan_1, 0.15, 0.85, 1.2}, {SC_eng_fan_2, 0.85, 0.7, 0.95}, NO_LAY, NO_LAY, NO_LAY}, {{SC_eng_fan_cabin, 0, 0.9, 1.1}, NO_LAY}, NO_LAY},
  {3.0, 1, 0, 0, 0, 0, 0, {{SC_eng_rocket, 0, 0.95, 1.05}, NO_LAY, NO_LAY, NO_LAY, NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {4.5, 1, 1000, 2000, 0, 0.4, 1, {PIECE(SC_eng_rotor_1, 17.8868, 8.6, 17.6), NO_LAY, NO_LAY, NO_LAY, NO_LAY}, {{SC_eng_rotor_cabin, 0, 0.7, 1.05}, NO_LAY}, NO_LAY},
  {13, 1, 1700, 11500, 0.7, 2, 1, {PIECE(SC_eng_dirtbike_1, 22.8995, 28, 155), PIECE(SC_eng_dirtbike_2, 39.9317, 28, 155), PIECE(SC_eng_dirtbike_3, 58.3072, 28, 155), PIECE(SC_eng_dirtbike_4, 93.7792, 28, 155), PIECE(SC_eng_dirtbike_5, 109.9751, 28, 155)}, {NO_LAY, NO_LAY}, NO_LAY},
  {12, 1, 1500, 14000, 0.7, 1, 1, {PIECE(SC_eng_sportbike_1, 10.1852, 11.5, 98), PIECE(SC_eng_sportbike_2, 18.7317, 11.5, 98), PIECE(SC_eng_sportbike_3, 30.993, 11.5, 98), PIECE(SC_eng_sportbike_4, 41.25, 11.5, 98), PIECE(SC_eng_sportbike_5, 59.7902, 11.5, 98)}, {NO_LAY, NO_LAY}, NO_LAY},
  {19, 1, 800, 6800, 0.7, 2, 1, {PIECE(SC_eng_v8_1, 5.69, 6.67, 45), PIECE(SC_eng_v8_2, 12.0224, 6.67, 45), PIECE(SC_eng_v8_3, 21.6949, 6.67, 45), PIECE(SC_eng_v8_4, 29.7632, 6.67, 45), NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {13.5, 1, 750, 6000, 0.45, 1.4, 1, {PIECE(SC_eng_outboard_1, 25.4032, 17, 46), PIECE(SC_eng_outboard_2, 29.7847, 17, 46), PIECE(SC_eng_outboard_3, 35.7784, 17, 46), NO_LAY, NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {14, 1, 650, 4800, 0.45, 1, 1, {PIECE(SC_eng_inboard_1, 8.5582, 7, 43), PIECE(SC_eng_v8_2, 12.0224, 7, 43), PIECE(SC_eng_inboard_2, 27.2021, 7, 43), PIECE(SC_eng_inboard_3, 40.7884, 7, 43), NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY},
  {10.5, 1, 1300, 7800, 0.45, 1.4, 1, {PIECE(SC_eng_jetski_1, 27.8195, 27, 84), PIECE(SC_eng_jetski_2, 49.6154, 27, 84), PIECE(SC_eng_jetski_3, 62.3701, 27, 84), PIECE(SC_eng_jetski_4, 70.1389, 27, 84), NO_LAY}, {NO_LAY, NO_LAY}, NO_LAY}
};
static constexpr double HOVER_HZ = 17.8868; // (the blades passing in the rotor's first piece)
static constexpr int layersOf(const EngLayer* L, int most) { int n = 0; while (n < most && L[n].clip >= 0) n++; return n; }
}

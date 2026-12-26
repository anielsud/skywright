// The engine voices and the sound clips, by number: what the physics (play.h: how long till an engine catches) and the mixer (sound.h) both go by.
#pragma once
namespace game {
enum { EV_PISTON, EV_RADIAL, EV_TURBOPROP, EV_ELECTRIC, EV_JET, EV_FAN, EV_ROCKET, EV_ROTOR, EV_DIRTBIKE, EV_SPORTBIKE, EV_V8, EV_OUTBOARD, EV_INBOARD, EV_JETSKI, EV_KINDS, EV_MOTOR = EV_DIRTBIKE }; // (src/soundClips.js VOICES)
// every clip the game's sounds name (src/soundClips.js CLIPS: the same list in the same order). The first thirty are the living world's (heard.h Heard::AIRPORT ...)
#define CLIPS_(X) X(amb_airport) X(amb_town) X(amb_city) X(wind_high) X(wind_storm) X(amb_cowbells) X(rain_canopy) X(veh_road) X(amb_waterfall) X(amb_river) X(bird_flock) X(bird_gull) X(bird_crow) X(siren_1) X(siren_2) X(train_horn) \
  X(w_piston_idle) X(w_piston_high) X(w_radial_idle) X(w_radial_high) X(w_turbo_idle) X(w_turbo_high) X(w_jet_idle) X(w_jet_high) X(w_fan_idle) X(w_fan_high) X(w_rocket_idle) X(w_rocket_high) X(w_rotor_idle) X(w_rotor_high) \
  X(eng_piston_idle) X(eng_piston_high) X(eng_piston_cabin) X(eng_radial_idle) X(eng_radial_high) X(eng_turboprop_ext) X(eng_turboprop_idle) X(eng_turboprop_high) X(eng_jet_idle) X(eng_jet_high) X(eng_jet_ab) X(eng_fan_idle) X(eng_fan_cabin) X(eng_rocket) X(eng_rotor_idle) X(eng_rotor_high) X(eng_rotor_cabin) \
  X(eng_start_piston) X(eng_spool) X(eng_start_jet) X(eng_stop_piston) X(eng_stop_jet) \
  X(wind_ext) X(wind_cockpit) X(roll_runway) X(roll_grass) X(roll_dirt) X(roll_snow) X(water_taxi) X(float_slap) X(rain) X(amb_sea) X(amb_lake) X(amb_night) X(amb_day) X(fire_loop) X(rattle_loop) \
  X(bump_1) X(bump_2) X(bump_3) X(groan) X(creak_1) X(creak_2) X(creak_3) X(bld_wood) X(crash_metal) X(bld_crumble) X(debris_big) X(bld_glass_1) X(bld_glass_2) X(debris_small) X(bld_settle) X(bld_collapse) X(bld_collapse_big) X(sonic_rumble) \
  X(tyre_chirp) X(splash) X(glass) X(explosion) X(boom) X(thunder_1) X(thunder_2) X(thunder_3) X(bird_strike) X(sw_gear) X(gear_motor) X(sw_flaps) \
  X(ms_chime) X(ms_beep) X(ms_go) X(ms_fanfare) X(ms_fail) X(ms_record) X(vo_checkpoint) X(vo_three) X(vo_two) X(vo_one) X(vo_go) X(vo_complete) X(vo_aww) X(vo_record) X(vo_pullup) X(vo_stall) X(vo_sinkrate) X(vo_gear) X(vo_bank) X(vo_rotate) X(vo_posrate) X(vo_smooth) X(vo_firm) X(vo_100) X(vo_50) X(vo_40) X(vo_30) X(vo_20) X(vo_10)
#define CLIP_ENUM_(n) SC_##n,
enum { CLIPS_(CLIP_ENUM_) SC_CLIPS, SC_NONE = -1 };
static_assert(SC_CLIPS <= 144); // (border/sound.h has: 6 words of 24 bits)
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
  {1, 0, SC_eng_spool, SC_eng_stop_jet, 1, 0.6, 2.8, 2.6, 4.2, 0.5, 2.5, 8, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.45, 0.45, 0.9, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
  {1, 1, SC_NONE, SC_NONE, 1, 1, 0.8, 0.75, 1.3, 0, 0.35, 1.2, 0},
};
// Each kind's recorded layers (idle, high, the cockpit's idle and power, afterburner): the clip and its rate at n = 0 and n = 1 (n: revs for a propeller, spool for a turbine); level; rpm0..rpm1: what n goes by (0: by the spool)
struct EngRec { double level, rpm0, rpm1; struct { int clip; double a, b; } layer[5]; };
#define NO_LAYER {SC_NONE, 0, 0}
static constexpr EngRec ENG_REC[EV_KINDS] = {
  {3.6, 700, 2700, {{SC_eng_piston_idle, 0.8, 1.25}, {SC_eng_piston_high, 0.82, 1.08}, NO_LAYER, {SC_eng_piston_cabin, 0.85, 1.1}, NO_LAYER}},
  {2.7, 600, 2600, {{SC_eng_radial_idle, 0.8, 1.25}, {SC_eng_radial_high, 0.75, 1.0}, NO_LAYER, NO_LAYER, NO_LAYER}},
  {3.1, 1000, 2000, {{SC_eng_turboprop_ext, 0.78, 0.95}, {SC_eng_turboprop_ext, 0.92, 1.12}, {SC_eng_turboprop_idle, 0.9, 1.05}, {SC_eng_turboprop_high, 0.9, 1.05}, NO_LAYER}},
  {},
  {2.1, 0, 0, {{SC_eng_jet_idle, 0.85, 1.15}, {SC_eng_jet_high, 0.8, 1.08}, NO_LAYER, NO_LAYER, {SC_eng_jet_ab, 0.95, 1.05}}},
  {2.2, 0, 0, {{SC_eng_fan_idle, 0.85, 1.2}, {SC_eng_jet_high, 0.68, 0.88}, NO_LAYER, {SC_eng_fan_cabin, 0.9, 1.1}, NO_LAYER}},
  {3.0, 0, 0, {NO_LAYER, {SC_eng_rocket, 0.95, 1.05}, NO_LAYER, NO_LAYER, NO_LAYER}},
  {4.5, 1000, 2000, {{SC_eng_rotor_idle, 0.75, 1.15}, {SC_eng_rotor_high, 0.45, 0.8}, NO_LAYER, {SC_eng_rotor_cabin, 0.7, 1.05}, NO_LAYER}},
};
}

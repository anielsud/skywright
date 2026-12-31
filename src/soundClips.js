// The sounds by number, as kern/engines.h has them (the same lists in the same order: tools/test/soundk.js). '': no such clip.
export const VOICES = ['piston', 'radial', 'turboprop', 'electric', 'jet', 'fan', 'rocket', 'rotor', 'dirtbike', 'sportbike', 'v8', 'outboard', 'inboard', 'jetski'];
export const CLIPS = [
  'amb_airport', 'amb_town', 'amb_city', 'wind_high', 'wind_storm', 'amb_cowbells', 'rain_canopy', 'veh_road', 'amb_waterfall', 'amb_river', 'bird_flock', 'bird_gull', 'bird_crow', 'siren_1', 'siren_2', 'train_horn', 'train_roll',
  'eng_piston_1', 'eng_piston_3', 'eng_radial_1', 'eng_radial_4', 'eng_turboprop_1', 'eng_turboprop_2', 'eng_jet_1', 'eng_jet_3', 'eng_fan_1', 'eng_fan_2', '', 'eng_rocket', 'eng_rotor_1', 'eng_rotor_1', // (another's plane: its slowest and fastest piece, a kind)
  'eng_piston_1', 'eng_piston_2', 'eng_piston_3', 'eng_piston_in', 'eng_radial_1', 'eng_radial_2', 'eng_radial_3', 'eng_radial_4', 'eng_turboprop_1', 'eng_turboprop_2', 'eng_turboprop_in1', 'eng_turboprop_in2', 'eng_jet_1', 'eng_jet_2', 'eng_jet_3', 'eng_jet_ab', 'eng_fan_1', 'eng_fan_2', 'eng_fan_cabin', 'eng_rocket', 'eng_rotor_1', 'eng_rotor_cabin',
  'eng_dirtbike_1', 'eng_dirtbike_2', 'eng_dirtbike_3', 'eng_dirtbike_4', 'eng_dirtbike_5', 'eng_sportbike_1', 'eng_sportbike_2', 'eng_sportbike_3', 'eng_sportbike_4', 'eng_sportbike_5', 'eng_v8_1', 'eng_v8_2', 'eng_v8_3', 'eng_v8_4', 'eng_outboard_1', 'eng_outboard_2', 'eng_outboard_3', 'eng_inboard_1', 'eng_inboard_2', 'eng_inboard_3', 'eng_jetski_1', 'eng_jetski_2', 'eng_jetski_3', 'eng_jetski_4',
  'eng_start_piston', 'eng_spool', 'eng_start_jet', 'eng_stop_piston', 'eng_stop_jet',
  'wind_ext', 'wind_cockpit', 'roll_runway', 'roll_grass', 'roll_dirt', 'roll_snow', 'water_taxi', 'float_slap', 'rain', 'amb_sea', 'amb_lake', 'amb_night', 'amb_day', 'fire_loop', 'rattle_loop',
  'bump_1', 'bump_2', 'bump_3', 'groan', 'creak_1', 'creak_2', 'creak_3', 'bld_wood', 'crash_metal', 'bld_crumble', 'debris_big', 'bld_glass_1', 'bld_glass_2', 'debris_small', 'bld_settle', 'bld_collapse', 'bld_collapse_big', 'sonic_rumble',
  'tyre_chirp', 'splash', 'glass', 'explosion', 'boom', 'thunder_1', 'thunder_2', 'thunder_3', 'bird_strike', 'sw_gear', 'gear_motor', 'sw_flaps',
  'skid_tar', 'skid_loose', 'scrape', 'buffet', 'flap', 'water_fast', 'amb_city_high', 'tyre_chirp_2', 'tyre_chirp_3', 'crash_small_1', 'crash_small_2', 'crash_small_3', 'crash_big_2', 'crash_big_3', 'explosion_2', 'explosion_3', 'splash_2', 'splash_3', 'splash_small_1', 'splash_small_2', 'exhaust_1', 'exhaust_2', 'exhaust_3', 'exhaust_pop', 'bird_song_1', 'bird_song_2', 'bird_song_3', 'bird_song_4', 'step_hard_1', 'step_hard_2', 'step_hard_3', 'step_grass_1', 'step_grass_2', 'step_grass_3', 'step_grit_1', 'step_grit_2', 'step_grit_3', 'step_snow_1', 'step_snow_2', 'step_snow_3',
  'ms_chime', 'ms_beep', 'ms_go', 'ms_fanfare', 'ms_fail', 'ms_record', 'vo_checkpoint', 'vo_three', 'vo_two', 'vo_one', 'vo_go', 'vo_complete', 'vo_aww', 'vo_record',
  'vo_pullup', 'vo_stall', 'vo_sinkrate', 'vo_gear', 'vo_bank', 'vo_rotate', 'vo_posrate', 'vo_smooth', 'vo_firm', 'vo_100', 'vo_50', 'vo_40', 'vo_30', 'vo_20', 'vo_10', // (the voice in the cockpit)
];
// what the game asks to be played by name (kern/sound.h PL_*): the first fifteen are worked out there; the rest are the page's own foley, asked for by the game
export const PLAYS = ['impact', 'crack', 'glass', 'explosion', 'step', 'chirp', 'splash', 'gear', 'flaps', 'thunder', 'bird', 'ring', 'rocket', 'warn', 'sonicboom',
  'click', 'clank', 'pop', 'place', 'remove', 'paint', 'select', 'rotate', 'move', 'flip', 'undo', 'redo', 'load', 'save'];
export const MISSIONS = ['checkpoint', 'count', 'go', 'win', 'ok', 'fail', 'record'];
export const SPACES = ['open', 'alpine', 'canyon', 'islands'];
// the page's own recordings (the hangar's tools and its room), numbered after the game's and the noises made at the start (kern/speaker.cpp OWN)
export const OWN_CLIPS = { at: CLIPS.length + 4, names: ['ws_place_1', 'ws_place_2', 'ws_place_3', 'ws_clunk_1', 'ws_clunk_2', 'ws_clunk_3', 'ws_ratchet_1', 'ws_ratchet_2', 'ws_tick_1', 'ws_tick_2', 'ws_spray_1', 'ws_spray_2', 'ws_select_1', 'ws_select_2', 'ws_toolbox', 'ws_button', 'amb_hangar'] };

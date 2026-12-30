// A frame's numbers of all that sounds, as they lie in the border's Sound section from `ear` on (border/sound.h): written by the mixer's rules (sound.h), read by what makes the sound (speaker.cpp).
#pragma once
struct SoundRow {
  enum { KINDS = 14, ENG = 52, CARS = 6, PLANES = 4, VOICES = CARS + PLANES + 2, VOICE = 15, WBEDS = 7, WBED = 4, BEDS = 15, WORLD = VOICES * VOICE + WBEDS * WBED };
  float ear[9], lp, music, space, air[32], beds[BEDS * 2], eng[KINDS * ENG], shore[5], world[WORLD]; // (shore: where the nearest bit of it is, the low-pass of the air between, and how wide it's heard, 0 a point .. 1 all round)
};
